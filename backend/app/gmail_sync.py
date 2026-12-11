import json
import logging
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import SessionLocal
from .google_oauth import build_gmail_credentials, has_gmail_scope
from .models import GoogleOAuthToken, Notification, Subscription, Workspace
from .notifications_engine import send_push_notification
from .schemas import Currency, GmailSyncResponseOut, ParsedSubscriptionCandidateOut
from .serializers import compute_price_hike, parse_price_history
from .gmail_pipeline import GMAIL_RECENT_SYNC_MAX_RESULTS
from .smart_import import GMAIL_RECENT_SYNC_QUERY, fetch_and_scan_gmail

logger = logging.getLogger(__name__)

STALE_SYNC_INTERVAL = timedelta(hours=24)


def _format_money(amount: float, currency: Currency, strip_zero_cents: bool = False) -> str:
    rounded = round(float(amount), 2)
    whole = strip_zero_cents and abs(rounded - round(rounded)) < 0.005
    if currency == "TRY":
        if whole:
            num_str = f"{int(round(rounded)):,}".replace(",", ".")
        else:
            num_str = (
                f"{rounded:,.2f}".replace(",", "_").replace(".", ",").replace("_", ".")
            )
        return f"₺{num_str}"
    if currency == "EUR":
        num_str = (
            f"{int(round(rounded)):,}" if whole else f"{rounded:,.2f}"
        ).replace(",", "_").replace(".", ",").replace("_", ".")
        return f"€{num_str}"
    num_str = f"{int(round(rounded)):,}" if whole else f"{rounded:,.2f}"
    return f"${num_str}"


def _match_candidate(
    sub: Subscription, candidates: list[ParsedSubscriptionCandidateOut]
) -> ParsedSubscriptionCandidateOut | None:
    sub_name = sub.service_name.strip().lower()
    for cand in candidates:
        if cand.intent == "FREE_TRIAL" or cand.status == "trial":
            continue
        if cand.currency != sub.currency:
            continue
        if sub.catalog_id and cand.catalog_id and sub.catalog_id == cand.catalog_id:
            return cand
        if cand.service_name.strip().lower() == sub_name:
            return cand
    return None


def _has_duplicate_hike_notification(
    db: Session, user_id: str, subscription_id: str, new_amount: float
) -> bool:
    existing_rows = db.scalars(
        select(Notification).where(
            Notification.user_id == user_id,
            Notification.type == "price_hike",
            Notification.subscription_id == subscription_id,
        )
    ).all()
    for row in existing_rows:
        if row.detected_amount is not None and abs(float(row.detected_amount) - new_amount) < 0.01:
            return True
    return False


def sync_user_gmail_for_hikes(
    user_id: str, db: Session, *, force: bool = False
) -> GmailSyncResponseOut:
    token_row = db.get(GoogleOAuthToken, user_id)
    if (
        token_row is None
        or not token_row.access_token
        or not has_gmail_scope(token_row.scopes)
    ):
        return GmailSyncResponseOut(
            synced=False,
            skipped=True,
            reason="not_connected",
        )

    now_utc = datetime.now(timezone.utc)
    if not force and token_row.last_gmail_sync_at is not None:
        last_sync = token_row.last_gmail_sync_at
        if last_sync.tzinfo is None:
            last_sync = last_sync.replace(tzinfo=timezone.utc)
        if (now_utc - last_sync) < STALE_SYNC_INTERVAL:
            return GmailSyncResponseOut(
                synced=False,
                skipped=True,
                reason="fresh",
                last_gmail_sync_at=token_row.last_gmail_sync_at,
            )

    active_subs = db.scalars(
        select(Subscription)
        .join(Workspace, Subscription.workspace_id == Workspace.id)
        .where(Workspace.user_id == user_id, Subscription.status == "active")
    ).all()
    if not active_subs:
        return GmailSyncResponseOut(
            synced=False,
            skipped=True,
            reason="no_active_subscriptions",
            last_gmail_sync_at=token_row.last_gmail_sync_at,
        )

    creds = build_gmail_credentials(token_row, db)
    scanned_count, candidates = fetch_and_scan_gmail(
        creds, max_results=GMAIL_RECENT_SYNC_MAX_RESULTS, query=GMAIL_RECENT_SYNC_QUERY
    )
    ws_types = {
        ws.id: ws.type
        for ws in db.scalars(select(Workspace).where(Workspace.user_id == user_id)).all()
    }

    updated_sub_ids: list[str] = []
    created_notifs: list[Notification] = []
    hikes_created = 0
    today = date.today()

    for sub in active_subs:
        cand = _match_candidate(sub, candidates)
        if cand is None:
            continue

        old_amount = round(float(sub.amount), 2)
        new_amount = round(float(cand.amount), 2)
        detected_date = cand.last_paid_date or cand.detected_date or today

        hike = compute_price_hike(
            old_amount,
            new_amount,
            sub.currency,  # type: ignore[arg-type]
            sub.billing_cycle,  # type: ignore[arg-type]
            detected_date,
            shared_count=max(1, int(getattr(sub, "shared_count", 1) or 1)),
        )
        if hike is None:
            continue

        history = [pt.model_dump(mode="json") for pt in parse_price_history(sub.price_history)]
        if not history and old_amount > 0:
            seed_date = sub.created_at.date().isoformat() if sub.created_at else today.isoformat()
            history.append(
                {"date": seed_date, "amount": old_amount, "currency": sub.currency}
            )
        history.append(
            {"date": detected_date.isoformat(), "amount": new_amount, "currency": sub.currency}
        )

        sub.previous_amount = old_amount
        sub.amount = new_amount
        sub.price_changed_at = detected_date
        sub.price_history = json.dumps(history[-24:], ensure_ascii=False)
        db.add(sub)
        updated_sub_ids.append(sub.id)

        if not _has_duplicate_hike_notification(db, user_id, sub.id, new_amount):
            old_str = _format_money(hike.previous_amount, hike.currency)
            new_str = _format_money(hike.current_amount, hike.currency)
            annual_try_str = _format_money(
                hike.annual_impact_try, "TRY", strip_zero_cents=True
            )
            body_text = (
                f"{old_str} → {new_str} "
                f"(+%{hike.increase_percent} • Yıllık +{annual_try_str} ek yük)"
            )
            notif = Notification(
                user_id=user_id,
                workspace=ws_types.get(sub.workspace_id),
                type="price_hike",
                title=f"Zam Tespit Edildi: {sub.service_name}",
                body=body_text,
                message=body_text,
                target_route="/insights#zam-dedektoru",
                dedup_key=f"price_hike:{sub.id}:{new_amount:.2f}",
                subscription_id=sub.id,
                detected_amount=new_amount,
                is_read=False,
            )
            db.add(notif)
            created_notifs.append(notif)
            hikes_created += 1

    token_row.last_gmail_sync_at = now_utc
    db.add(token_row)
    db.commit()

    for item in created_notifs:
        db.refresh(item)
        send_push_notification(user_id, item, db=db)

    return GmailSyncResponseOut(
        synced=True,
        skipped=False,
        scanned_messages=scanned_count,
        hikes_detected=hikes_created,
        updated_subscription_ids=updated_sub_ids,
        last_gmail_sync_at=token_row.last_gmail_sync_at,
    )


def run_daily_gmail_hike_sync() -> None:
    db = SessionLocal()
    try:
        tokens = db.scalars(
            select(GoogleOAuthToken).where(GoogleOAuthToken.refresh_token.isnot(None))
        ).all()
        for row in tokens:
            if not has_gmail_scope(row.scopes):
                continue
            try:
                res = sync_user_gmail_for_hikes(row.user_id, db, force=True)
                if res.hikes_detected > 0:
                    logger.info(
                        "Daily Gmail sync detected %d price hike(s) for user %s",
                        res.hikes_detected,
                        row.user_id,
                    )
            except Exception as exc:
                db.rollback()
                logger.warning(
                    "Daily Gmail sync failed for user %s (%s)",
                    row.user_id,
                    type(exc).__name__,
                )
    finally:
        db.close()
