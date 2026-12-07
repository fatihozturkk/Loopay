import logging
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from .currency import convert_to_try
from .database import SessionLocal
from .models import DevicePushToken, Notification, NotificationPreference, Subscription, Workspace
from .schemas import Currency, NotificationOut
from .serializers import (
    compute_price_hike,
    rollover_overdue_active_subscriptions,
    serialize_subscription,
)

logger = logging.getLogger(__name__)


def format_notification_money(
    amount: float, currency: Currency | str = "TRY", strip_zero_cents: bool = False
) -> str:
    rounded = round(float(amount), 2)
    whole = strip_zero_cents and abs(rounded - round(rounded)) < 0.005
    cur = currency.upper()
    if cur == "TRY":
        if whole:
            num_str = f"{int(round(rounded)):,}".replace(",", ".")
        else:
            num_str = (
                f"{rounded:,.2f}".replace(",", "_").replace(".", ",").replace("_", ".")
            )
        return f"₺{num_str}"
    if cur == "EUR":
        num_str = (
            f"{int(round(rounded)):,}" if whole else f"{rounded:,.2f}"
        ).replace(",", "_").replace(".", ",").replace("_", ".")
        return f"€{num_str}"
    num_str = f"{int(round(rounded)):,}" if whole else f"{rounded:,.2f}"
    return f"${num_str}"


def serialize_notification(notif: Notification) -> NotificationOut:
    body_text = notif.body or notif.message
    message_text = notif.message or body_text
    return NotificationOut(
        id=notif.id,
        user_id=notif.user_id,
        workspace=notif.workspace,
        type=notif.type,  # type: ignore[arg-type]
        title=notif.title,
        body=body_text,
        message=message_text,
        target_route=notif.target_route,
        dedup_key=notif.dedup_key,
        subscription_id=notif.subscription_id,
        is_read=notif.is_read,
        created_at=notif.created_at,
    )


def get_or_create_preferences(db: Session, user_id: str) -> NotificationPreference:
    prefs = db.get(NotificationPreference, user_id)
    if prefs is not None:
        return prefs
    prefs = NotificationPreference(user_id=user_id)
    db.add(prefs)
    db.commit()
    db.refresh(prefs)
    return prefs


def send_push_notification(
    user_id: str, notification: Notification, db: Session | None = None
) -> int:
    owns_session = db is None
    session = db or SessionLocal()
    try:
        tokens = session.scalars(
            select(DevicePushToken).where(
                DevicePushToken.user_id == user_id,
                DevicePushToken.is_active.is_(True),
            )
        ).all()
        if not tokens:
            return 0

        payload = {
            "title": notification.title,
            "body": notification.body or notification.message,
            "data": {
                "notification_id": notification.id,
                "type": notification.type,
                "target_route": notification.target_route,
                "workspace": notification.workspace,
                "subscription_id": notification.subscription_id,
            },
        }
        # Ready hook for FCM / Expo Push HTTP dispatch
        logger.info(
            "Dispatching push notification type=%s user_id=%s devices=%d platforms=%s payload=%s",
            notification.type,
            user_id,
            len(tokens),
            sorted({t.platform for t in tokens}),
            payload["data"],
        )
        return len(tokens)
    finally:
        if owns_session:
            session.close()


def evaluate_user_notifications(
    user_id: str,
    db: Session | None = None,
    *,
    today: date | None = None,
) -> list[Notification]:
    owns_session = db is None
    session = db or SessionLocal()
    ref_today = today or date.today()
    try:
        prefs = get_or_create_preferences(session, user_id)
        workspaces = session.scalars(
            select(Workspace).where(Workspace.user_id == user_id)
        ).all()
        if not workspaces:
            return []

        ws_by_id = {ws.id: ws for ws in workspaces}
        subs = list(
            session.scalars(
                select(Subscription).where(
                    Subscription.workspace_id.in_(list(ws_by_id.keys()))
                )
            ).all()
        )
        if not subs:
            return []

        rollover_overdue_active_subscriptions(session, subs, today=ref_today)

        existing_rows = session.scalars(
            select(Notification).where(Notification.user_id == user_id)
        ).all()
        seen_keys: set[str] = {
            row.dedup_key for row in existing_rows if row.dedup_key
        }
        existing_hike_pairs: set[tuple[str, float]] = {
            (row.subscription_id, round(float(row.detected_amount), 2))
            for row in existing_rows
            if row.type == "price_hike"
            and row.subscription_id is not None
            and row.detected_amount is not None
        }

        created: list[Notification] = []

        def _queue_notif(
            *,
            workspace: str | None,
            notif_type: str,
            title: str,
            body: str,
            target_route: str,
            dedup_key: str,
            subscription_id: str | None = None,
            detected_amount: float | None = None,
        ) -> None:
            if dedup_key in seen_keys:
                return
            seen_keys.add(dedup_key)
            notif = Notification(
                user_id=user_id,
                workspace=workspace,
                type=notif_type,
                title=title,
                body=body,
                message=body,
                target_route=target_route,
                dedup_key=dedup_key,
                subscription_id=subscription_id,
                detected_amount=detected_amount,
                is_read=False,
            )
            session.add(notif)
            created.append(notif)

        # Evaluate per subscription: 1) Free Trial ending <= 2d, 2) Price Hike
        for sub in subs:
            ws = ws_by_id.get(sub.workspace_id)
            ws_type = ws.type if ws else None
            serialized = serialize_subscription(sub, today=ref_today)

            if sub.status == "trial" and prefs.trial_alerts_enabled:
                end_date = sub.trial_end_date or serialized.next_renewal_date
                days_left = (end_date - ref_today).days
                if 0 <= days_left <= 2:
                    price_str = format_notification_money(
                        float(sub.amount) / max(1, int(getattr(sub, "shared_count", 1) or 1)),
                        sub.currency,
                    )
                    if days_left == 0:
                        when_phrase = "bugün"
                    elif days_left == 1:
                        when_phrase = "yarın"
                    else:
                        when_phrase = "2 gün sonra"
                    body_text = (
                        f"Ücretsiz denemen {when_phrase} {price_str}'e dönüyor. "
                        "Ücret kesilmeden kontrol et."
                    )
                    _queue_notif(
                        workspace=ws_type,
                        notif_type="trial_ending",
                        title=f"Ücretsiz Deneme Uyarısı: {sub.service_name}",
                        body=body_text,
                        target_route="/trials",
                        dedup_key=f"trial_ending:{sub.id}:{end_date.isoformat()}",
                        subscription_id=sub.id,
                    )

            if sub.status == "active" and prefs.price_hike_alerts_enabled:
                hike = compute_price_hike(
                    sub.previous_amount,
                    sub.amount,
                    sub.currency,  # type: ignore[arg-type]
                    sub.billing_cycle,  # type: ignore[arg-type]
                    sub.price_changed_at,
                    shared_count=max(1, int(getattr(sub, "shared_count", 1) or 1)),
                )
                rounded_amt = round(float(sub.amount), 2)
                if hike is not None and (sub.id, rounded_amt) not in existing_hike_pairs:
                    old_str = format_notification_money(hike.previous_amount, hike.currency)
                    new_str = format_notification_money(hike.current_amount, hike.currency)
                    annual_try_str = format_notification_money(
                        hike.annual_impact_try, "TRY", strip_zero_cents=True
                    )
                    _queue_notif(
                        workspace=ws_type,
                        notif_type="price_hike",
                        title=f"Zam Tespit Edildi: {sub.service_name}",
                        body=(
                            f"{old_str} → {new_str} "
                            f"(+%{hike.increase_percent} • Yıllık +{annual_try_str} ek yük)"
                        ),
                        target_route="/insights#zam-dedektoru",
                        dedup_key=f"price_hike:{sub.id}:{rounded_amt:.2f}",
                        subscription_id=sub.id,
                        detected_amount=rounded_amt,
                    )

        # Evaluate per workspace: 3) Sanal Kart limit <= 3d, 4) Weekly summary <= 7d
        iso_year, iso_week, _ = ref_today.isocalendar()
        week_tag = f"{iso_year}-W{iso_week:02d}"

        for ws in workspaces:
            ws_subs = [
                serialize_subscription(s, today=ref_today)
                for s in subs
                if s.workspace_id == ws.id and s.status == "active"
            ]
            if not ws_subs:
                continue

            # 3. Sanal Kart Limit Hatırlatması (renewing within 0..3 days)
            if prefs.virtual_card_alerts_enabled:
                vcard_subs = [
                    s
                    for s in ws_subs
                    if "sanal kart" in (s.payment_label or "").lower()
                    and 0 <= s.days_until_renewal <= 3
                ]
                if vcard_subs:
                    vcard_subs.sort(key=lambda item: item.days_until_renewal)
                    total_try = round(sum(s.amount_try for s in vcard_subs), 2)
                    total_str = format_notification_money(total_try, "TRY")
                    earliest_date = min(s.next_renewal_date for s in vcard_subs)
                    names = ", ".join(s.service_name for s in vcard_subs[:3])
                    if len(vcard_subs) > 3:
                        names += f" ve {len(vcard_subs) - 3} abonelik"
                    _queue_notif(
                        workspace=ws.type,
                        notif_type="virtual_card_limit",
                        title="Sanal Kart Limit Hatırlatması",
                        body=(
                            f"Önümüzdeki 3 gün içinde {names} için Sanal Kart limitinde "
                            f"toplam {total_str} bulundurun."
                        ),
                        target_route="/subscriptions",
                        dedup_key=(
                            f"virtual_card_limit:{ws.id}:{earliest_date.isoformat()}:"
                            f"{len(vcard_subs)}:{total_try:.2f}"
                        ),
                    )

            # 4. Haftalık Özet (single combined alert for upcoming 7-day renewals)
            if prefs.weekly_summary_enabled:
                upcoming_7 = [
                    s for s in ws_subs if 0 <= s.days_until_renewal <= 7
                ]
                if upcoming_7:
                    total_try = round(sum(s.amount_try for s in upcoming_7), 2)
                    total_str = format_notification_money(total_try, "TRY")
                    ws_label = "Kurumsal" if ws.type == "business" else "Şahsi"
                    _queue_notif(
                        workspace=ws.type,
                        notif_type="weekly_summary",
                        title=f"Haftalık Ödeme Özeti ({ws_label})",
                        body=(
                            f"Önümüzdeki 7 gün içinde {len(upcoming_7)} aktif aboneliğiniz için "
                            f"toplam {total_str} yenileme planlanıyor."
                        ),
                        target_route="/calendar",
                        dedup_key=f"weekly_summary:{ws.id}:{week_tag}",
                    )

        if created:
            session.commit()
            for item in created:
                session.refresh(item)
                send_push_notification(user_id, item, db=session)

        return created
    finally:
        if owns_session:
            session.close()
