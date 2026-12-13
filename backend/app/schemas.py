import re
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

Currency = Literal["TRY", "USD", "EUR"]
BillingCycle = Literal["monthly", "yearly", "trial"]
SubscriptionStatus = Literal["active", "trial", "paused", "cancelled"]
WorkspaceType = Literal["personal", "business"]
AdTierMode = Literal["standard", "minimal", "none"]
FeedbackCategory = Literal["feature", "bug", "ux", "pricing", "other"]
NotificationType = Literal[
    "price_hike",
    "trial_ending",
    "virtual_card_limit",
    "weekly_summary",
    "renewal",
    "info",
]
PushPlatform = Literal["ios", "android", "expo", "web"]


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    workspace: str | None = None
    type: NotificationType
    title: str
    body: str
    message: str
    target_route: str | None = None
    dedup_key: str | None = None
    subscription_id: str | None = None
    is_read: bool
    created_at: datetime


class NotificationsListOut(BaseModel):
    unread_count: int
    items: list[NotificationOut] = Field(default_factory=list)


class MarkAllReadResponseOut(BaseModel):
    updated_count: int


class DevicePushTokenRegisterRequest(BaseModel):
    token: str = Field(..., min_length=8, max_length=512)
    platform: PushPlatform = "expo"


class DevicePushTokenDeleteRequest(BaseModel):
    token: str | None = Field(default=None, min_length=1, max_length=512)


class DevicePushTokenOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    token: str
    platform: PushPlatform
    is_active: bool
    created_at: datetime


class NotificationPreferencesOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    trial_alerts_enabled: bool
    price_hike_alerts_enabled: bool
    virtual_card_alerts_enabled: bool
    weekly_summary_enabled: bool


class NotificationPreferencesUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    trial_alerts_enabled: bool | None = None
    price_hike_alerts_enabled: bool | None = None
    virtual_card_alerts_enabled: bool | None = None
    weekly_summary_enabled: bool | None = None


class GmailSyncResponseOut(BaseModel):
    synced: bool
    skipped: bool
    reason: str | None = None
    scanned_messages: int = 0
    hikes_detected: int = 0
    updated_subscription_ids: list[str] = Field(default_factory=list)
    last_gmail_sync_at: datetime | None = None

PAN_DIGITS_PATTERN = re.compile(r"(?:\d[ -]*){13,19}")


def validate_safe_payment_label(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Ödeme kanalı etiketi boş olamaz.")
    if PAN_DIGITS_PATTERN.search(cleaned):
        raise ValueError("Güvenlik gereği kart numarası girilemez; yalnızca etiket (örn. 'Sanal Kart') kullanın.")
    return cleaned


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    full_name: str
    picture: str | None = None
    gmail_connected: bool = False
    last_gmail_sync_at: datetime | None = None
    created_at: datetime


class GoogleAuthStatusOut(BaseModel):
    configured: bool
    redirect_uri: str


class ConnectedEmailAccountOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    provider: str
    email: str
    gmail_connected: bool
    subscription_count: int = 0
    created_at: datetime
    updated_at: datetime


class GoogleLinkUrlOut(BaseModel):
    auth_url: str


class GoogleAccountDeleteOut(BaseModel):
    ok: bool = True
    deleted_id: str
    deleted_subscriptions_count: int = 0


class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    full_name: str = Field(..., min_length=2, max_length=120)
    password: str = Field(..., min_length=6, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        val = v.strip().lower()
        if "@" not in val or "." not in val.split("@")[-1]:
            raise ValueError("Geçerli bir e-posta adresi girin.")
        return val


class LoginRequest(BaseModel):
    email: str
    password: str


class AuthResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    user: UserOut


class WorkspaceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    name: str
    type: WorkspaceType
    ad_tier_mode: AdTierMode
    ads_enabled: bool
    default_currency: Currency
    renewal_reminders_enabled: bool
    trial_reminders_enabled: bool
    email_notifications_enabled: bool
    created_at: datetime


class WorkspaceUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=100)
    ad_tier_mode: AdTierMode | None = None
    ads_enabled: bool | None = None
    default_currency: Currency | None = None
    renewal_reminders_enabled: bool | None = None
    trial_reminders_enabled: bool | None = None
    email_notifications_enabled: bool | None = None


class PriceHistoryPointOut(BaseModel):
    date: str
    amount: float
    currency: Currency


class PriceHikeOut(BaseModel):
    previous_amount: float
    current_amount: float
    currency: Currency
    increase_amount: float
    increase_percent: int
    annual_impact: float
    annual_impact_try: float
    detected_at: date | None = None


class SubscriptionPriceHikeItemOut(BaseModel):
    subscription_id: str
    service_name: str
    category: str
    billing_cycle: BillingCycle
    logo_slug: str | None = None
    domain: str | None = None
    icon_key: str | None = None
    brand_color: str | None = None
    previous_amount: float
    current_amount: float
    currency: Currency
    increase_amount: float
    increase_percent: int
    annual_impact: float
    annual_impact_try: float
    detected_at: date | None = None


class PriceHikesSummaryOut(BaseModel):
    workspace_id: str
    count: int
    total_annual_impact_try: float
    items: list[SubscriptionPriceHikeItemOut] = Field(default_factory=list)


class CatalogPlanOut(BaseModel):
    id: str
    label: str
    amount: float
    currency: Currency
    billing_cycle: BillingCycle


class CatalogServiceOut(BaseModel):
    id: str
    name: str
    category: str
    default_cycle: BillingCycle
    default_currency: Currency
    default_amount: float
    cancel_url: str
    icon_key: str
    brand_color: str
    logo_slug: str | None = None
    domain: str | None = None
    sender_domains: list[str] = Field(default_factory=list)
    recommended_for: Literal["personal", "business", "both"]
    plans: list[CatalogPlanOut] = Field(default_factory=list)


class SubscriptionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    workspace_id: str
    service_name: str = Field(..., min_length=1, max_length=120)
    catalog_id: str | None = Field(default=None, max_length=64)
    category: str = Field(..., min_length=1, max_length=64)
    amount: float = Field(..., ge=0)
    currency: Currency = "TRY"
    billing_cycle: BillingCycle = "monthly"
    shared_count: int = Field(default=1, ge=1, le=20)
    status: SubscriptionStatus = "active"
    next_renewal_date: date
    trial_start_date: date | None = None
    trial_end_date: date | None = None
    payment_label: str = Field(default="Sanal Kart", min_length=1, max_length=80)
    cancel_url: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=1000)
    icon_key: str | None = Field(default=None, max_length=64)
    brand_color: str | None = Field(default=None, max_length=16)
    previous_amount: float | None = Field(default=None, ge=0)
    price_changed_at: date | None = None
    price_history: list[PriceHistoryPointOut] | None = None
    source_email: str | None = Field(default=None, max_length=255)

    @field_validator("payment_label")
    @classmethod
    def check_payment_label(cls, v: str) -> str:
        return validate_safe_payment_label(v)


class SubscriptionUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    service_name: str | None = Field(default=None, min_length=1, max_length=120)
    category: str | None = Field(default=None, min_length=1, max_length=64)
    amount: float | None = Field(default=None, ge=0)
    currency: Currency | None = None
    billing_cycle: BillingCycle | None = None
    shared_count: int | None = Field(default=None, ge=1, le=20)
    status: SubscriptionStatus | None = None
    next_renewal_date: date | None = None
    trial_start_date: date | None = None
    trial_end_date: date | None = None
    payment_label: str | None = Field(default=None, min_length=1, max_length=80)
    cancel_url: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=1000)
    icon_key: str | None = Field(default=None, max_length=64)
    brand_color: str | None = Field(default=None, max_length=16)
    previous_amount: float | None = Field(default=None, ge=0)
    price_changed_at: date | None = None
    price_history: list[PriceHistoryPointOut] | None = None
    source_email: str | None = Field(default=None, max_length=255)

    @field_validator("payment_label")
    @classmethod
    def check_payment_label(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return validate_safe_payment_label(v)


class ConvertTrialRequest(BaseModel):
    billing_cycle: Literal["monthly", "yearly"] = "monthly"
    amount: float | None = Field(default=None, ge=0)
    next_renewal_date: date | None = None


class SubscriptionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    service_name: str
    catalog_id: str | None
    category: str
    amount: float
    currency: Currency
    billing_cycle: BillingCycle
    shared_count: int = 1
    status: SubscriptionStatus
    next_renewal_date: date
    trial_start_date: date | None
    trial_end_date: date | None = None
    payment_label: str
    cancel_url: str | None
    notes: str | None
    icon_key: str | None
    brand_color: str | None
    logo_slug: str | None = None
    domain: str | None = None
    previous_amount: float | None = None
    price_changed_at: date | None = None
    price_history: list[PriceHistoryPointOut] = Field(default_factory=list)
    price_hike: PriceHikeOut | None = None
    source_email: str | None = None
    amount_try: float
    monthly_equivalent_try: float
    days_until_renewal: int
    created_at: datetime
    updated_at: datetime


class BulkSubscriptionItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    service_name: str = Field(..., min_length=1, max_length=120)
    catalog_id: str | None = Field(default=None, max_length=64)
    category: str = Field(..., min_length=1, max_length=64)
    amount: float = Field(..., ge=0)
    currency: Currency = "TRY"
    billing_cycle: BillingCycle = "monthly"
    shared_count: int = Field(default=1, ge=1, le=20)
    status: SubscriptionStatus = "active"
    next_renewal_date: date
    trial_start_date: date | None = None
    trial_end_date: date | None = None
    payment_label: str = Field(default="Sanal Kart", min_length=1, max_length=80)
    cancel_url: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=1000)
    icon_key: str | None = Field(default=None, max_length=64)
    brand_color: str | None = Field(default=None, max_length=16)
    previous_amount: float | None = Field(default=None, ge=0)
    price_changed_at: date | None = None
    price_history: list[PriceHistoryPointOut] | None = None
    source_email: str | None = Field(default=None, max_length=255)

    @field_validator("payment_label")
    @classmethod
    def check_payment_label(cls, v: str) -> str:
        return validate_safe_payment_label(v)


class BulkSubscriptionCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    workspace_id: str
    items: list[BulkSubscriptionItem] = Field(..., min_length=1, max_length=50)


class BulkSubscriptionCreateResponse(BaseModel):
    created_count: int
    subscriptions: list[SubscriptionOut]


class ParseTextRequest(BaseModel):
    text: str = Field(..., min_length=3, max_length=50000)


class ParsedSubscriptionCandidateOut(BaseModel):
    service_name: str
    amount: float
    currency: Currency
    detected_date: date | None
    suggested_next_renewal_date: date
    billing_cycle: BillingCycle
    confidence: Literal["high", "medium", "low"]
    catalog_id: str | None
    category: str
    cancel_url: str | None
    icon_key: str | None
    brand_color: str | None
    logo_slug: str | None = None
    domain: str | None = None
    from_address: str | None = None
    source_subject: str | None = None
    source_excerpt: str
    occurrences_count: int = 1
    detection_reason: Literal["recurring", "explicit_subscription", "catalog_match", "Ücretsiz Deneme"] | None = None
    detection_label: str | None = None
    confidence_score: int = 0
    intent: Literal["RECEIPT", "PRICE_CHANGE", "RENEWAL_NOTICE", "CANCELLATION", "FREE_TRIAL"] | None = None
    status: SubscriptionStatus | None = None
    trial_start_date: date | None = None
    trial_end_date: date | None = None
    previous_amount: float | None = None
    last_paid_date: date | None = None
    price_hike: PriceHikeOut | None = None
    price_history: list[PriceHistoryPointOut] = Field(default_factory=list)
    source_email: str | None = None


class SmartImportParseResponseOut(BaseModel):
    source_type: Literal["text", "csv", "pdf", "gmail"]
    filename: str | None = None
    total_lines_scanned: int
    candidates: list[ParsedSubscriptionCandidateOut]


class ImportSubscriptionsRequest(BaseModel):
    subscriptions: list[dict] | None = None
    csv_content: str | None = None


class ImportResult(BaseModel):
    imported_count: int
    skipped_count: int
    errors: list[str]


class CategoryBreakdownOut(BaseModel):
    category: str
    monthly_total_try: float
    percentage: float
    count: int
    color: str


class BillingCycleBreakdownOut(BaseModel):
    billing_cycle: BillingCycle
    label: str
    monthly_total_try: float
    percentage: float
    count: int


class CurrencyExposureOut(BaseModel):
    currency: Currency
    original_monthly_total: float
    monthly_total_try: float
    count: int


class MonthlyTrendPointOut(BaseModel):
    month_key: str
    label: str
    total_try: float
    is_current: bool


class ExchangeRatesOut(BaseModel):
    TRY: float
    USD: float
    EUR: float
    GBP: float | None = None
    updated_at: datetime | None = None
    source: Literal["live", "fallback"] = "live"


class FxRatesOut(BaseModel):
    TRY: float = 1.0
    USD: float
    EUR: float
    GBP: float
    updated_at: datetime
    source: Literal["live", "fallback"]


class AnalyticsSummaryOut(BaseModel):
    workspace_id: str
    workspace_type: WorkspaceType
    monthly_total_try: float
    annual_total_try: float
    upcoming_7_days_total_try: float
    upcoming_7_days_count: int
    active_count: int
    trial_count: int
    paused_count: int
    cancelled_count: int
    post_trial_monthly_exposure_try: float
    by_category: list[CategoryBreakdownOut]
    by_billing_cycle: list[BillingCycleBreakdownOut]
    by_currency: list[CurrencyExposureOut]
    monthly_trend: list[MonthlyTrendPointOut]
    top_subscriptions: list[SubscriptionOut]
    exchange_rates: ExchangeRatesOut
    price_hikes: list[SubscriptionPriceHikeItemOut] = Field(default_factory=list)
    total_annual_hike_impact_try: float = 0.0


class FeedbackCreate(BaseModel):
    workspace_type: WorkspaceType = "personal"
    category: FeedbackCategory = "feature"
    rating: int = Field(..., ge=1, le=5)
    message: str = Field(..., min_length=3, max_length=2000)
    platform: Literal["web", "mobile"] = "web"


class FeedbackOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    workspace_type: WorkspaceType
    category: FeedbackCategory
    rating: int
    message: str
    platform: Literal["web", "mobile"]
    created_at: datetime
