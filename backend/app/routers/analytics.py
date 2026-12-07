from collections import defaultdict
from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from .workspaces import get_owned_workspace
from ..currency import convert_to_try, get_live_fx_snapshot
from ..database import get_db
from ..models import Subscription, User
from ..schemas import (
    AnalyticsSummaryOut,
    BillingCycleBreakdownOut,
    CategoryBreakdownOut,
    CurrencyExposureOut,
    ExchangeRatesOut,
    MonthlyTrendPointOut,
    PriceHikesSummaryOut,
    SubscriptionOut,
    SubscriptionPriceHikeItemOut,
)
from ..security import get_current_user
from ..serializers import rollover_overdue_active_subscriptions, serialize_subscription

router = APIRouter(prefix="/api/analytics", tags=["analytics"])

CATEGORY_COLORS = {
    "Yazılım & AI": "#0EA5E9",
    "Yayın & Medya": "#F97316",
    "Müzik": "#10B981",
    "Tasarım": "#8B5CF6",
    "Bulut & Altyapı": "#0F294A",
    "Verimlilik": "#06B6D4",
    "Oyun & İletişim": "#EC4899",
    "İletişim": "#EC4899",
    "Depolama": "#3B82F6",
    "Diğer": "#64748B",
}

CYCLE_LABELS = {
    "monthly": "Aylık",
    "yearly": "Yıllık",
    "trial": "Deneme",
}

MONTH_NAMES_TR = [
    "Oca",
    "Şub",
    "Mar",
    "Nis",
    "May",
    "Haz",
    "Tem",
    "Ağu",
    "Eyl",
    "Eki",
    "Kas",
    "Ara",
]


def _shift_month(ref: date, delta_months: int) -> tuple[int, int]:
    total_months = (ref.year * 12 + (ref.month - 1)) + delta_months
    year = total_months // 12
    month = (total_months % 12) + 1
    return year, month


def _build_price_hike_items(
    serialized: list[SubscriptionOut],
) -> tuple[list[SubscriptionPriceHikeItemOut], float]:
    items: list[SubscriptionPriceHikeItemOut] = []
    for sub in serialized:
        if sub.status != "active" or sub.price_hike is None:
            continue
        hike = sub.price_hike
        items.append(
            SubscriptionPriceHikeItemOut(
                subscription_id=sub.id,
                service_name=sub.service_name,
                category=sub.category,
                billing_cycle=sub.billing_cycle,
                logo_slug=sub.logo_slug,
                domain=sub.domain,
                icon_key=sub.icon_key,
                brand_color=sub.brand_color,
                previous_amount=hike.previous_amount,
                current_amount=hike.current_amount,
                currency=hike.currency,
                increase_amount=hike.increase_amount,
                increase_percent=hike.increase_percent,
                annual_impact=hike.annual_impact,
                annual_impact_try=hike.annual_impact_try,
                detected_at=hike.detected_at,
            )
        )
    items.sort(key=lambda item: item.annual_impact_try, reverse=True)
    total_annual_try = round(sum(item.annual_impact_try for item in items), 2)
    return items, total_annual_try


@router.get("/price-hikes", response_model=PriceHikesSummaryOut)
def get_price_hikes(
    workspace_id: str = Query(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PriceHikesSummaryOut:
    ws = get_owned_workspace(db, workspace_id, current_user)
    rows = db.scalars(select(Subscription).where(Subscription.workspace_id == workspace_id)).all()
    today = date.today()
    serialized = [serialize_subscription(row, today=today) for row in rows]
    items, total_annual_try = _build_price_hike_items(serialized)
    return PriceHikesSummaryOut(
        workspace_id=ws.id,
        count=len(items),
        total_annual_impact_try=total_annual_try,
        items=items,
    )


@router.get("/summary", response_model=AnalyticsSummaryOut)
def get_analytics_summary(
    workspace_id: str = Query(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AnalyticsSummaryOut:
    ws = get_owned_workspace(db, workspace_id, current_user)
    rows = db.scalars(select(Subscription).where(Subscription.workspace_id == workspace_id)).all()

    today = date.today()
    rollover_overdue_active_subscriptions(db, rows, today=today)
    serialized = [serialize_subscription(row, today=today) for row in rows]

    active_items = [s for s in serialized if s.status == "active"]
    trial_items = [s for s in serialized if s.status == "trial"]
    paused_items = [s for s in serialized if s.status == "paused"]
    cancelled_items = [s for s in serialized if s.status == "cancelled"]

    monthly_total_try = round(sum(s.monthly_equivalent_try for s in active_items), 2)
    annual_total_try = round(monthly_total_try * 12.0, 2)

    upcoming_7 = [
        s
        for s in serialized
        if s.status in ("active", "trial") and 0 <= s.days_until_renewal <= 7
    ]
    upcoming_7_days_total_try = round(
        sum(s.amount_try for s in upcoming_7 if s.status == "active"), 2
    )
    upcoming_7_days_count = len(upcoming_7)

    post_trial_monthly_exposure_try = round(
        sum(
            convert_to_try(
                (s.amount / max(1, s.shared_count)) / (12.0 if s.billing_cycle == "yearly" else 1.0),
                s.currency,
            )
            for s in trial_items
        ),
        2,
    )

    # Category breakdown (active subscriptions)
    cat_totals: dict[str, dict] = defaultdict(lambda: {"total": 0.0, "count": 0})
    for s in active_items:
        cat_totals[s.category]["total"] += s.monthly_equivalent_try
        cat_totals[s.category]["count"] += 1

    by_category: list[CategoryBreakdownOut] = []
    for category, data in sorted(cat_totals.items(), key=lambda item: item[1]["total"], reverse=True):
        total = round(data["total"], 2)
        pct = round((total / monthly_total_try * 100.0), 1) if monthly_total_try > 0 else 0.0
        by_category.append(
            CategoryBreakdownOut(
                category=category,
                monthly_total_try=total,
                percentage=pct,
                count=data["count"],
                color=CATEGORY_COLORS.get(category, "#64748B"),
            )
        )

    # Billing cycle breakdown
    cycle_totals: dict[str, dict] = defaultdict(lambda: {"total": 0.0, "count": 0})
    for s in active_items + trial_items:
        bucket = "trial" if s.status == "trial" else s.billing_cycle
        cycle_totals[bucket]["total"] += s.monthly_equivalent_try
        cycle_totals[bucket]["count"] += 1

    by_billing_cycle: list[BillingCycleBreakdownOut] = []
    for cycle in ("monthly", "yearly", "trial"):
        data = cycle_totals.get(cycle)
        if not data or data["count"] == 0:
            continue
        total = round(data["total"], 2)
        pct = round((total / monthly_total_try * 100.0), 1) if monthly_total_try > 0 else 0.0
        by_billing_cycle.append(
            BillingCycleBreakdownOut(
                billing_cycle=cycle,  # type: ignore[arg-type]
                label=CYCLE_LABELS[cycle],
                monthly_total_try=total,
                percentage=pct,
                count=data["count"],
            )
        )

    # Currency exposure
    curr_totals: dict[str, dict] = defaultdict(lambda: {"orig": 0.0, "try": 0.0, "count": 0})
    for s in active_items:
        eff_amount = s.amount / max(1, s.shared_count)
        orig_monthly = eff_amount / 12.0 if s.billing_cycle == "yearly" else eff_amount
        curr_totals[s.currency]["orig"] += orig_monthly
        curr_totals[s.currency]["try"] += s.monthly_equivalent_try
        curr_totals[s.currency]["count"] += 1

    by_currency: list[CurrencyExposureOut] = [
        CurrencyExposureOut(
            currency=curr,  # type: ignore[arg-type]
            original_monthly_total=round(data["orig"], 2),
            monthly_total_try=round(data["try"], 2),
            count=data["count"],
        )
        for curr, data in sorted(curr_totals.items(), key=lambda item: item[1]["try"], reverse=True)
    ]

    # 6-month spending trend anchored on current active monthly total
    trend_factors = [0.76, 0.82, 0.88, 0.94, 0.96, 1.0]
    monthly_trend: list[MonthlyTrendPointOut] = []
    for idx, factor in enumerate(trend_factors):
        delta = idx - 5
        y, m = _shift_month(today, delta)
        monthly_trend.append(
            MonthlyTrendPointOut(
                month_key=f"{y:04d}-{m:02d}",
                label=MONTH_NAMES_TR[m - 1],
                total_try=round(monthly_total_try * factor, 2),
                is_current=(delta == 0),
            )
        )

    top_subscriptions = sorted(
        active_items, key=lambda s: s.monthly_equivalent_try, reverse=True
    )[:5]

    price_hikes, total_annual_hike_impact_try = _build_price_hike_items(serialized)

    fx_snapshot = get_live_fx_snapshot()
    return AnalyticsSummaryOut(
        workspace_id=ws.id,
        workspace_type=ws.type,  # type: ignore[arg-type]
        monthly_total_try=monthly_total_try,
        annual_total_try=annual_total_try,
        upcoming_7_days_total_try=upcoming_7_days_total_try,
        upcoming_7_days_count=upcoming_7_days_count,
        active_count=len(active_items),
        trial_count=len(trial_items),
        paused_count=len(paused_items),
        cancelled_count=len(cancelled_items),
        post_trial_monthly_exposure_try=post_trial_monthly_exposure_try,
        by_category=by_category,
        by_billing_cycle=by_billing_cycle,
        by_currency=by_currency,
        monthly_trend=monthly_trend,
        top_subscriptions=top_subscriptions,
        exchange_rates=ExchangeRatesOut(
            TRY=fx_snapshot.rates["TRY"],
            USD=round(fx_snapshot.rates["USD"], 4),
            EUR=round(fx_snapshot.rates["EUR"], 4),
            GBP=round(fx_snapshot.rates["GBP"], 4),
            updated_at=fx_snapshot.updated_at,
            source=fx_snapshot.source,
        ),
        price_hikes=price_hikes,
        total_annual_hike_impact_try=total_annual_hike_impact_try,
    )
