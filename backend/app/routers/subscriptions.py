import csv
import io
import json
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import PlainTextResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from .workspaces import get_owned_workspace
from ..database import get_db
from ..models import Subscription, User
from ..schemas import (
    BulkSubscriptionCreateRequest,
    BulkSubscriptionCreateResponse,
    ConvertTrialRequest,
    ImportResult,
    ImportSubscriptionsRequest,
    SubscriptionCreate,
    SubscriptionOut,
    SubscriptionStatus,
    SubscriptionUpdate,
)
from ..security import get_current_user
from ..serializers import (
    parse_price_history,
    rollover_overdue_active_subscriptions,
    serialize_subscription,
)

router = APIRouter(prefix="/api/subscriptions", tags=["subscriptions"])


def _dump_price_history(raw_history) -> str | None:
    if not raw_history:
        return None
    serialized = [
        item.model_dump(mode="json") if hasattr(item, "model_dump") else dict(item)
        for item in raw_history
    ]
    return json.dumps(serialized, ensure_ascii=False)


def _record_manual_price_change(
    sub: Subscription, old_amount: float, new_amount: float, today: date
) -> None:
    history = [pt.model_dump(mode="json") for pt in parse_price_history(sub.price_history)]
    if not history and old_amount > 0:
        seed_date = sub.created_at.date().isoformat() if sub.created_at else today.isoformat()
        history.append(
            {"date": seed_date, "amount": round(float(old_amount), 2), "currency": sub.currency}
        )
    history.append(
        {"date": today.isoformat(), "amount": round(float(new_amount), 2), "currency": sub.currency}
    )
    sub.price_history = json.dumps(history[-24:], ensure_ascii=False)

    if old_amount > 0 and new_amount > old_amount and ((new_amount - old_amount) / old_amount) >= 0.01:
        sub.previous_amount = round(float(old_amount), 2)
        sub.price_changed_at = today
    elif new_amount < old_amount:
        sub.previous_amount = None
        sub.price_changed_at = None


def _get_owned_subscription(db: Session, subscription_id: str, user: User) -> Subscription:
    sub = db.get(Subscription, subscription_id)
    if sub is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Abonelik bulunamadı.")
    get_owned_workspace(db, sub.workspace_id, user)
    return sub


@router.get("/export")
def export_subscriptions(
    workspace_id: str = Query(...),
    format: str = Query(default="json", pattern="^(json|csv)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_owned_workspace(db, workspace_id, current_user)
    rows = list(
        db.scalars(
            select(Subscription)
            .where(Subscription.workspace_id == workspace_id)
            .order_by(Subscription.next_renewal_date.asc())
        ).all()
    )
    today = date.today()
    if rollover_overdue_active_subscriptions(db, rows, today=today):
        rows.sort(key=lambda r: r.next_renewal_date)

    if format == "csv":
        output = io.StringIO()
        writer = csv.DictWriter(
            output,
            fieldnames=[
                "service_name",
                "category",
                "amount",
                "currency",
                "billing_cycle",
                "shared_count",
                "status",
                "next_renewal_date",
                "trial_start_date",
                "trial_end_date",
                "payment_label",
                "cancel_url",
                "notes",
                "source_email",
            ],
        )
        writer.writeheader()
        for row in rows:
            writer.writerow(
                {
                    "service_name": row.service_name,
                    "category": row.category,
                    "amount": row.amount,
                    "currency": row.currency,
                    "billing_cycle": row.billing_cycle,
                    "shared_count": max(1, int(getattr(row, "shared_count", 1) or 1)),
                    "status": row.status,
                    "next_renewal_date": row.next_renewal_date.isoformat(),
                    "trial_start_date": row.trial_start_date.isoformat() if row.trial_start_date else "",
                    "trial_end_date": row.trial_end_date.isoformat() if row.trial_end_date else "",
                    "payment_label": row.payment_label,
                    "cancel_url": row.cancel_url or "",
                    "notes": row.notes or "",
                    "source_email": row.source_email or "",
                }
            )
        return PlainTextResponse(
            content=output.getvalue(),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="loopay-backup.csv"'},
        )

    serialized = [serialize_subscription(row, today=today).model_dump(mode="json") for row in rows]
    return PlainTextResponse(
        content=json.dumps({"subscriptions": serialized}, ensure_ascii=False, indent=2),
        media_type="application/json; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="loopay-backup.json"'},
    )


@router.post("/import", response_model=ImportResult)
def import_subscriptions(
    payload: ImportSubscriptionsRequest,
    workspace_id: str = Query(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ImportResult:
    get_owned_workspace(db, workspace_id, current_user)

    items: list[dict] = []
    if payload.subscriptions:
        items = payload.subscriptions
    elif payload.csv_content:
        reader = csv.DictReader(io.StringIO(payload.csv_content))
        items = [dict(row) for row in reader]
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="İçe aktarmak için JSON veya CSV içeriği sağlanmalıdır.",
        )

    imported_count = 0
    skipped_count = 0
    errors: list[str] = []

    allowed_fields = {
        "service_name",
        "catalog_id",
        "category",
        "amount",
        "currency",
        "billing_cycle",
        "shared_count",
        "status",
        "next_renewal_date",
        "trial_start_date",
        "trial_end_date",
        "payment_label",
        "cancel_url",
        "notes",
        "icon_key",
        "brand_color",
        "source_email",
    }

    for idx, raw in enumerate(items, start=1):
        try:
            filtered = {k: v for k, v in raw.items() if k in allowed_fields and v not in ("", None)}
            filtered["workspace_id"] = workspace_id
            if "amount" in filtered:
                filtered["amount"] = float(filtered["amount"])
            if "shared_count" in filtered:
                filtered["shared_count"] = int(filtered["shared_count"])
            validated = SubscriptionCreate.model_validate(filtered)
            sub = Subscription(**validated.model_dump())
            db.add(sub)
            imported_count += 1
        except Exception as exc:
            skipped_count += 1
            errors.append(f"Satır {idx}: {exc}")

    db.commit()
    return ImportResult(
        imported_count=imported_count,
        skipped_count=skipped_count,
        errors=errors[:20],
    )


@router.get("", response_model=list[SubscriptionOut])
def list_subscriptions(
    workspace_id: str = Query(...),
    status_filter: SubscriptionStatus | None = Query(default=None, alias="status"),
    category: str | None = Query(default=None),
    q: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[SubscriptionOut]:
    get_owned_workspace(db, workspace_id, current_user)

    stmt = select(Subscription).where(Subscription.workspace_id == workspace_id)
    if status_filter:
        stmt = stmt.where(Subscription.status == status_filter)
    if category:
        stmt = stmt.where(Subscription.category == category)

    rows = list(db.scalars(stmt.order_by(Subscription.next_renewal_date.asc())).all())
    today = date.today()
    if rollover_overdue_active_subscriptions(db, rows, today=today):
        rows.sort(key=lambda r: r.next_renewal_date)

    if q:
        needle = q.strip().lower()
        rows = [
            r
            for r in rows
            if needle in r.service_name.lower()
            or needle in r.category.lower()
            or needle in r.payment_label.lower()
        ]

    return [serialize_subscription(row, today=today) for row in rows]


@router.post("", response_model=SubscriptionOut, status_code=status.HTTP_201_CREATED)
def create_subscription(
    payload: SubscriptionCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SubscriptionOut:
    get_owned_workspace(db, payload.workspace_id, current_user)

    data = payload.model_dump()
    if data.get("price_history") is not None:
        data["price_history"] = _dump_price_history(payload.price_history)
    if data["billing_cycle"] == "trial" and data["status"] == "active":
        data["status"] = "trial"
    if data["status"] == "trial":
        if data.get("trial_start_date") is None:
            data["trial_start_date"] = date.today()
        if data.get("trial_end_date") is not None:
            data["next_renewal_date"] = data["trial_end_date"]
        else:
            data["trial_end_date"] = data["next_renewal_date"]

    sub = Subscription(**data)
    db.add(sub)
    db.commit()
    db.refresh(sub)
    return serialize_subscription(sub)


@router.post(
    "/bulk",
    response_model=BulkSubscriptionCreateResponse,
    status_code=status.HTTP_201_CREATED,
)
def bulk_create_subscriptions(
    payload: BulkSubscriptionCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BulkSubscriptionCreateResponse:
    get_owned_workspace(db, payload.workspace_id, current_user)

    existing_rows = list(
        db.scalars(
            select(Subscription).where(
                Subscription.workspace_id == payload.workspace_id,
                Subscription.status != "cancelled",
            )
        ).all()
    )

    primary_norm = (current_user.email or "").strip().lower()

    def _find_matching_existing(item_data: dict) -> Subscription | None:
        src_email = (item_data.get("source_email") or "").strip().lower()
        if not src_email:
            return None
        item_key = (item_data.get("catalog_id") or item_data["service_name"]).strip().lower()
        item_cur = item_data.get("currency")
        item_cycle = item_data.get("billing_cycle")
        item_amt = float(item_data.get("amount") or 0.0)
        for row in existing_rows:
            row_key = (row.catalog_id or row.service_name).strip().lower()
            if row_key != item_key or row.currency != item_cur or row.billing_cycle != item_cycle:
                continue
            row_src = (row.source_email or "").strip().lower()
            if row_src:
                if row_src == src_email:
                    return row
            elif primary_norm and src_email == primary_norm and abs(float(row.amount) - item_amt) < 0.01:
                return row
        return None

    today = date.today()
    created_rows: list[Subscription] = []
    for item in payload.items:
        data = item.model_dump()
        data["workspace_id"] = payload.workspace_id
        if data.get("source_email"):
            data["source_email"] = data["source_email"].strip().lower()
        if data.get("price_history") is not None:
            data["price_history"] = _dump_price_history(item.price_history)
        if data["billing_cycle"] == "trial" and data["status"] == "active":
            data["status"] = "trial"
        if data["status"] == "trial":
            if data.get("trial_start_date") is None:
                data["trial_start_date"] = today
            if data.get("trial_end_date") is not None:
                data["next_renewal_date"] = data["trial_end_date"]
            else:
                data["trial_end_date"] = data["next_renewal_date"]

        matched = _find_matching_existing(data)
        if matched is not None:
            matched.amount = data["amount"]
            matched.next_renewal_date = data["next_renewal_date"]
            if data.get("source_email"):
                matched.source_email = data["source_email"]
            if data.get("previous_amount") is not None:
                matched.previous_amount = data["previous_amount"]
            if data.get("price_changed_at") is not None:
                matched.price_changed_at = data["price_changed_at"]
            if data.get("price_history") is not None:
                matched.price_history = data["price_history"]
            if data.get("trial_start_date") is not None:
                matched.trial_start_date = data["trial_start_date"]
            if data.get("trial_end_date") is not None:
                matched.trial_end_date = data["trial_end_date"]
            db.add(matched)
            created_rows.append(matched)
            continue

        sub = Subscription(**data)
        db.add(sub)
        existing_rows.append(sub)
        created_rows.append(sub)

    db.commit()
    for sub in created_rows:
        db.refresh(sub)

    return BulkSubscriptionCreateResponse(
        created_count=len(created_rows),
        subscriptions=[serialize_subscription(sub, today=today) for sub in created_rows],
    )


@router.get("/{subscription_id}", response_model=SubscriptionOut)
def get_subscription(
    subscription_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SubscriptionOut:
    sub = _get_owned_subscription(db, subscription_id, current_user)
    today = date.today()
    rollover_overdue_active_subscriptions(db, [sub], today=today)
    return serialize_subscription(sub, today=today)


@router.patch("/{subscription_id}", response_model=SubscriptionOut)
@router.put("/{subscription_id}", response_model=SubscriptionOut)
def update_subscription(
    subscription_id: str,
    payload: SubscriptionUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SubscriptionOut:
    sub = _get_owned_subscription(db, subscription_id, current_user)
    updates = payload.model_dump(exclude_unset=True)
    old_amount = float(sub.amount)

    for key, value in updates.items():
        setattr(sub, key, value)

    if "amount" in updates and round(float(sub.amount), 2) != round(old_amount, 2):
        _record_manual_price_change(sub, old_amount, float(sub.amount), date.today())

    db.add(sub)
    db.commit()
    db.refresh(sub)
    return serialize_subscription(sub)


@router.post("/{subscription_id}/convert-trial", response_model=SubscriptionOut)
def convert_trial_to_active(
    subscription_id: str,
    payload: ConvertTrialRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SubscriptionOut:
    sub = _get_owned_subscription(db, subscription_id, current_user)
    sub.status = "active"
    sub.billing_cycle = payload.billing_cycle
    if payload.amount is not None:
        sub.amount = payload.amount
    if payload.next_renewal_date is not None:
        sub.next_renewal_date = payload.next_renewal_date
    elif sub.next_renewal_date <= date.today():
        days = 365 if payload.billing_cycle == "yearly" else 30
        sub.next_renewal_date = date.today() + timedelta(days=days)

    db.add(sub)
    db.commit()
    db.refresh(sub)
    return serialize_subscription(sub)


@router.delete("/{subscription_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_subscription(
    subscription_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    sub = _get_owned_subscription(db, subscription_id, current_user)
    db.delete(sub)
    db.commit()
