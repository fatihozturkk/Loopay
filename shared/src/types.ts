export type Currency = 'TRY' | 'USD' | 'EUR';

export type BillingCycle = 'monthly' | 'yearly' | 'trial';

export type SubscriptionStatus = 'active' | 'trial' | 'paused' | 'cancelled';

export type WorkspaceType = 'personal' | 'business';

export type AdTierMode = 'standard' | 'minimal' | 'none';

export interface User {
  id: string;
  email: string;
  full_name: string;
  picture?: string | null;
  gmail_connected?: boolean;
  last_gmail_sync_at?: string | null;
  created_at: string;
}

export interface GoogleAuthStatus {
  configured: boolean;
  redirect_uri: string;
}

export interface ConnectedEmailAccount {
  id: string;
  provider: string;
  email: string;
  gmail_connected: boolean;
  subscription_count: number;
  created_at: string;
  updated_at: string;
}

export interface GoogleLinkUrlResponse {
  auth_url: string;
}

export interface DeleteGoogleAccountResponse {
  ok: boolean;
  deleted_id: string;
  deleted_subscriptions_count: number;
}

export interface AuthResponse {
  access_token: string;
  token_type: 'bearer';
  user: User;
}

export interface Workspace {
  id: string;
  user_id: string;
  name: string;
  type: WorkspaceType;
  ad_tier_mode: AdTierMode;
  ads_enabled: boolean;
  default_currency: Currency;
  renewal_reminders_enabled: boolean;
  trial_reminders_enabled: boolean;
  email_notifications_enabled: boolean;
  created_at: string;
}

export interface WorkspaceUpdate {
  name?: string;
  ad_tier_mode?: AdTierMode;
  ads_enabled?: boolean;
  default_currency?: Currency;
  renewal_reminders_enabled?: boolean;
  trial_reminders_enabled?: boolean;
  email_notifications_enabled?: boolean;
}

export interface PriceHistoryPoint {
  date: string;
  amount: number;
  currency: Currency;
}

export interface PriceHike {
  previous_amount: number;
  current_amount: number;
  currency: Currency;
  increase_amount: number;
  increase_percent: number;
  annual_impact: number;
  annual_impact_try: number;
  detected_at: string | null;
}

export interface SubscriptionPriceHikeItem {
  subscription_id: string;
  service_name: string;
  category: string;
  billing_cycle: BillingCycle;
  logo_slug: string | null;
  domain: string | null;
  icon_key: string | null;
  brand_color: string | null;
  previous_amount: number;
  current_amount: number;
  currency: Currency;
  increase_amount: number;
  increase_percent: number;
  annual_impact: number;
  annual_impact_try: number;
  detected_at: string | null;
}

export interface PriceHikesSummary {
  workspace_id: string;
  count: number;
  total_annual_impact_try: number;
  items: SubscriptionPriceHikeItem[];
}

export interface CatalogPlan {
  id: string;
  label: string;
  amount: number;
  currency: Currency;
  billing_cycle: BillingCycle;
}

export interface CatalogService {
  id: string;
  name: string;
  category: string;
  default_cycle: BillingCycle;
  default_currency: Currency;
  default_amount: number;
  cancel_url: string;
  icon_key: string;
  brand_color: string;
  logo_slug: string | null;
  domain: string | null;
  sender_domains?: string[];
  recommended_for: 'personal' | 'business' | 'both';
  plans: CatalogPlan[];
}

export interface Subscription {
  id: string;
  workspace_id: string;
  service_name: string;
  catalog_id: string | null;
  category: string;
  amount: number;
  currency: Currency;
  billing_cycle: BillingCycle;
  shared_count?: number;
  status: SubscriptionStatus;
  next_renewal_date: string; // YYYY-MM-DD
  trial_start_date: string | null; // YYYY-MM-DD
  trial_end_date?: string | null; // YYYY-MM-DD
  payment_label: string;
  cancel_url: string | null;
  notes: string | null;
  icon_key: string | null;
  brand_color: string | null;
  logo_slug: string | null;
  domain: string | null;
  previous_amount?: number | null;
  price_changed_at?: string | null;
  price_history?: PriceHistoryPoint[];
  price_hike?: PriceHike | null;
  source_email?: string | null;
  amount_try: number;
  monthly_equivalent_try: number;
  days_until_renewal: number;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionCreate {
  workspace_id: string;
  service_name: string;
  catalog_id?: string | null;
  category: string;
  amount: number;
  currency: Currency;
  billing_cycle: BillingCycle;
  shared_count?: number;
  status: SubscriptionStatus;
  next_renewal_date: string;
  trial_start_date?: string | null;
  trial_end_date?: string | null;
  payment_label: string;
  cancel_url?: string | null;
  notes?: string | null;
  icon_key?: string | null;
  brand_color?: string | null;
  previous_amount?: number | null;
  price_changed_at?: string | null;
  price_history?: PriceHistoryPoint[];
  source_email?: string | null;
}

export type BulkSubscriptionItem = Omit<SubscriptionCreate, 'workspace_id'>;

export interface BulkSubscriptionCreateRequest {
  workspace_id: string;
  items: BulkSubscriptionItem[];
}

export interface BulkSubscriptionCreateResponse {
  created_count: number;
  subscriptions: Subscription[];
}

export interface ParsedSubscriptionCandidate {
  service_name: string;
  amount: number;
  currency: Currency;
  detected_date: string | null;
  suggested_next_renewal_date: string;
  billing_cycle: BillingCycle;
  confidence: 'high' | 'medium' | 'low';
  catalog_id: string | null;
  category: string;
  cancel_url: string | null;
  icon_key: string | null;
  brand_color: string | null;
  logo_slug: string | null;
  domain: string | null;
  from_address?: string | null;
  source_subject?: string | null;
  source_excerpt: string;
  occurrences_count?: number;
  detection_reason?: 'recurring' | 'explicit_subscription' | 'catalog_match' | 'Ücretsiz Deneme' | null;
  detection_label?: string | null;
  intent?: 'RECEIPT' | 'PRICE_CHANGE' | 'RENEWAL_NOTICE' | 'CANCELLATION' | 'FREE_TRIAL' | null;
  status?: SubscriptionStatus | null;
  trial_start_date?: string | null;
  trial_end_date?: string | null;
  last_paid_date?: string | null;
  price_hike?: PriceHike | null;
  price_history?: PriceHistoryPoint[];
  source_email?: string | null;
}

export interface SmartImportParseResponse {
  source_type: 'text' | 'csv' | 'pdf' | 'gmail';
  filename: string | null;
  total_lines_scanned: number;
  candidates: ParsedSubscriptionCandidate[];
}

export interface SubscriptionUpdate {
  service_name?: string;
  category?: string;
  amount?: number;
  currency?: Currency;
  billing_cycle?: BillingCycle;
  shared_count?: number;
  status?: SubscriptionStatus;
  next_renewal_date?: string;
  trial_start_date?: string | null;
  trial_end_date?: string | null;
  payment_label?: string;
  cancel_url?: string | null;
  notes?: string | null;
  icon_key?: string | null;
  brand_color?: string | null;
  previous_amount?: number | null;
  price_changed_at?: string | null;
  price_history?: PriceHistoryPoint[];
  source_email?: string | null;
}

export interface CategoryBreakdown {
  category: string;
  monthly_total_try: number;
  percentage: number;
  count: number;
  color: string;
}

export interface BillingCycleBreakdown {
  billing_cycle: BillingCycle;
  label: string;
  monthly_total_try: number;
  percentage: number;
  count: number;
}

export interface CurrencyExposure {
  currency: Currency;
  original_monthly_total: number;
  monthly_total_try: number;
  count: number;
}

export interface MonthlyTrendPoint {
  month_key: string;
  label: string;
  total_try: number;
  is_current: boolean;
}

export interface ExchangeRates {
  TRY: number;
  USD: number;
  EUR: number;
  GBP?: number;
  updated_at?: string | null;
  source?: 'live' | 'fallback';
}

export interface FxRates {
  TRY: number;
  USD: number;
  EUR: number;
  GBP: number;
  updated_at: string;
  source: 'live' | 'fallback';
}

export interface AnalyticsSummary {
  workspace_id: string;
  workspace_type: WorkspaceType;
  monthly_total_try: number;
  annual_total_try: number;
  upcoming_7_days_total_try: number;
  upcoming_7_days_count: number;
  active_count: number;
  trial_count: number;
  paused_count: number;
  cancelled_count: number;
  post_trial_monthly_exposure_try: number;
  by_category: CategoryBreakdown[];
  by_billing_cycle: BillingCycleBreakdown[];
  by_currency: CurrencyExposure[];
  monthly_trend: MonthlyTrendPoint[];
  top_subscriptions: Subscription[];
  exchange_rates: ExchangeRates;
  price_hikes?: SubscriptionPriceHikeItem[];
  total_annual_hike_impact_try?: number;
}

export interface ImportResult {
  imported_count: number;
  skipped_count: number;
  errors: string[];
}

export interface FeedbackCreate {
  workspace_type: WorkspaceType;
  category: 'feature' | 'bug' | 'ux' | 'pricing' | 'other';
  rating: number;
  message: string;
  platform: 'web' | 'mobile';
}

export type NotificationType =
  | 'price_hike'
  | 'trial_ending'
  | 'virtual_card_limit'
  | 'weekly_summary'
  | 'renewal'
  | 'info';

export type PushPlatform = 'ios' | 'android' | 'expo' | 'web';

export interface NotificationItem {
  id: string;
  user_id: string;
  workspace?: string | null;
  type: NotificationType;
  title: string;
  body: string;
  message: string;
  target_route?: string | null;
  dedup_key?: string | null;
  subscription_id: string | null;
  is_read: boolean;
  created_at: string;
}

export interface NotificationsList {
  unread_count: number;
  items: NotificationItem[];
}

export interface NotificationPreferences {
  trial_alerts_enabled: boolean;
  price_hike_alerts_enabled: boolean;
  virtual_card_alerts_enabled: boolean;
  weekly_summary_enabled: boolean;
}

export type NotificationPreferencesUpdate = Partial<NotificationPreferences>;

export interface DevicePushTokenRegister {
  token: string;
  platform: PushPlatform;
}

export interface DevicePushTokenOut {
  id: string;
  user_id: string;
  token: string;
  platform: PushPlatform;
  is_active: boolean;
  created_at: string;
}

export interface GmailSyncResponse {
  synced: boolean;
  skipped: boolean;
  reason?: string | null;
  scanned_messages: number;
  hikes_detected: number;
  updated_subscription_ids: string[];
  last_gmail_sync_at?: string | null;
}

export interface FeedbackItem extends FeedbackCreate {
  id: string;
  user_id: string;
  created_at: string;
}
