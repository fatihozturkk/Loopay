import calendar
import json
from collections.abc import Sequence
from datetime import date, timedelta
from urllib.parse import urlparse

from sqlalchemy.orm import Session

from .catalog import resolve_catalog_service
from .currency import convert_to_try, monthly_equivalent_try
from .models import Subscription
from .schemas import BillingCycle, Currency, PriceHikeOut, PriceHistoryPointOut, SubscriptionOut


def _extract_domain(url: str | None) -> str | None:
    if not url:
        return None
    try:
        host = urlparse(url).hostname
        if not host:
            return None
        return host[4:] if host.startswith("www.") else host
    except Exception:
        return None


def compute_price_hike(
    previous_amount: float | None,
    current_amount: float,
    currency: Currency,
    billing_cycle: BillingCycle,
    detected_at: date | None = None,
    shared_count: int = 1,
) -> PriceHikeOut | None:
    if previous_amount is None or previous_amount <= 0:
        return None
    divisor = max(1, int(shared_count or 1))
    eff_prev = float(previous_amount) / divisor
    eff_curr = float(current_amount) / divisor
    diff = eff_curr - eff_prev
    if diff <= 0 or (diff / eff_prev) < 0.01:
        return None
    increase_amount = round(diff, 2)
    increase_percent = max(1, round((diff / eff_prev) * 100.0))
    annual_factor = 1.0 if billing_cycle == "yearly" else 12.0
    annual_impact = round(increase_amount * annual_factor, 2)
    annual_impact_try = convert_to_try(annual_impact, currency)
    return PriceHikeOut(
        previous_amount=round(eff_prev, 2),
        current_amount=round(eff_curr, 2),
        currency=currency,
        increase_amount=increase_amount,
        increase_percent=increase_percent,
        annual_impact=annual_impact,
        annual_impact_try=annual_impact_try,
        detected_at=detected_at,
    )


def parse_price_history(raw: str | None) -> list[PriceHistoryPointOut]:
    if not raw:
        return []
    try:
        loaded = json.loads(raw)
        if not isinstance(loaded, list):
            return []
        out: list[PriceHistoryPointOut] = []
        for item in loaded:
            if isinstance(item, dict) and "date" in item and "amount" in item:
                out.append(
                    PriceHistoryPointOut(
                        date=str(item["date"]),
                        amount=round(float(item["amount"]), 2),
                        currency=item.get("currency", "TRY"),
                    )
                )
        return out
    except Exception:
        return []


def _add_months_clamped(anchor: date, months: int) -> date:
    total = (anchor.year * 12 + (anchor.month - 1)) + months
    year = total // 12
    month = (total % 12) + 1
    max_day = calendar.monthrange(year, month)[1]
    return date(year, month, min(anchor.day, max_day))


def advance_renewal_date(
    next_renewal_date: date, billing_cycle: str, today: date | None = None
) -> date:
    ref_today = today or date.today()
    if next_renewal_date >= ref_today:
        return next_renewal_date

    cycle = (billing_cycle or "monthly").strip().lower()
    if cycle == "trial":
        return next_renewal_date

    if cycle == "weekly":
        days_behind = (ref_today - next_renewal_date).days
        steps = (days_behind + 6) // 7
        return next_renewal_date + timedelta(days=7 * steps)

    step_months = {"monthly": 1, "quarterly": 3, "yearly": 12}.get(cycle, 1)
    anchor = next_renewal_date
    months_diff = max(
        0, (ref_today.year - anchor.year) * 12 + (ref_today.month - anchor.month)
    )
    steps = max(1, months_diff // step_months)
    candidate = _add_months_clamped(anchor, steps * step_months)
    while candidate < ref_today:
        steps += 1
        candidate = _add_months_clamped(anchor, steps * step_months)
    return candidate


def rollover_overdue_active_subscriptions(
    db: Session, rows: Sequence[Subscription], today: date | None = None
) -> bool:
    ref_today = today or date.today()
    changed = False
    for sub in rows:
        if sub.status != "active" or sub.next_renewal_date >= ref_today:
            continue
        rolled = advance_renewal_date(sub.next_renewal_date, sub.billing_cycle, ref_today)
        if rolled != sub.next_renewal_date:
            sub.next_renewal_date = rolled
            db.add(sub)
            changed = True
    if changed:
        db.commit()
    return changed


def serialize_subscription(sub: Subscription, today: date | None = None) -> SubscriptionOut:
    ref_today = today or date.today()
    effective_renewal = (
        advance_renewal_date(sub.next_renewal_date, sub.billing_cycle, ref_today)
        if sub.status == "active" and sub.next_renewal_date < ref_today
        else sub.next_renewal_date
    )
    days_left = (effective_renewal - ref_today).days
    shared_count = max(1, int(getattr(sub, "shared_count", 1) or 1))
    effective_amount = float(sub.amount) / shared_count
    amount_try = convert_to_try(effective_amount, sub.currency)
    monthly_try = monthly_equivalent_try(effective_amount, sub.currency, sub.billing_cycle)
    if sub.status in ("paused", "cancelled", "trial"):
        monthly_try = 0.0

    matched = resolve_catalog_service(sub.catalog_id, sub.service_name)
    logo_slug = matched.logo_slug if matched else None
    domain = (matched.domain if matched else None) or _extract_domain(sub.cancel_url)
    icon_key = sub.icon_key or (matched.icon_key if matched else None)
    brand_color = sub.brand_color or (matched.brand_color if matched else None)

    price_hike = compute_price_hike(
        sub.previous_amount,
        sub.amount,
        sub.currency,  # type: ignore[arg-type]
        sub.billing_cycle,  # type: ignore[arg-type]
        sub.price_changed_at,
        shared_count=shared_count,
    )

    return SubscriptionOut(
        id=sub.id,
        workspace_id=sub.workspace_id,
        service_name=sub.service_name,
        catalog_id=sub.catalog_id or (matched.id if matched else None),
        category=sub.category,
        amount=round(float(sub.amount), 2),
        currency=sub.currency,  # type: ignore[arg-type]
        billing_cycle=sub.billing_cycle,  # type: ignore[arg-type]
        shared_count=shared_count,
        status=sub.status,  # type: ignore[arg-type]
        next_renewal_date=effective_renewal,
        trial_start_date=sub.trial_start_date,
        trial_end_date=sub.trial_end_date or (effective_renewal if sub.status == "trial" else None),
        payment_label=sub.payment_label,
        cancel_url=sub.cancel_url,
        notes=sub.notes,
        icon_key=icon_key,
        brand_color=brand_color,
        logo_slug=logo_slug,
        domain=domain,
        previous_amount=round(float(sub.previous_amount), 2) if sub.previous_amount is not None else None,
        price_changed_at=sub.price_changed_at,
        price_history=parse_price_history(sub.price_history),
        price_hike=price_hike,
        source_email=getattr(sub, "source_email", None),
        amount_try=amount_try,
        monthly_equivalent_try=monthly_try,
        days_until_renewal=days_left,
        created_at=sub.created_at,
        updated_at=sub.updated_at,
    )
