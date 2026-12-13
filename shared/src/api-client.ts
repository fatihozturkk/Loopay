import type {
  AnalyticsSummary,
  AuthResponse,
  BulkSubscriptionCreateRequest,
  BulkSubscriptionCreateResponse,
  CatalogService,
  ConnectedEmailAccount,
  DeleteGoogleAccountResponse,
  DevicePushTokenOut,
  DevicePushTokenRegister,
  FeedbackCreate,
  FeedbackItem,
  FxRates,
  GmailSyncResponse,
  GoogleAuthStatus,
  GoogleLinkUrlResponse,
  ImportResult,
  NotificationItem,
  NotificationPreferences,
  NotificationPreferencesUpdate,
  NotificationsList,
  PriceHikesSummary,
  SmartImportParseResponse,
  Subscription,
  SubscriptionCreate,
  SubscriptionStatus,
  SubscriptionUpdate,
  User,
  Workspace,
  WorkspaceType,
  WorkspaceUpdate,
} from './types';

export class LoopayApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

export class LoopayApiClient {
  private baseUrl: string;
  private getToken: () => string | null;

  constructor(baseUrl: string, getToken: () => string | null) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.getToken = getToken;
  }

  setBaseUrl(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = this.getToken();
    const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
    const headers: Record<string, string> = {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init.headers as Record<string, string> | undefined),
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        headers,
      });
    } catch {
      throw new LoopayApiError(
        0,
        'Sunucuya bağlanılamadı. Backend sunucusunun çalıştığından emin olun.'
      );
    }

    if (!response.ok) {
      let detail =
        response.status >= 500
          ? `Sunucu hatası (HTTP ${response.status}). Backend sunucusunun çalıştığından emin olun.`
          : `HTTP ${response.status}`;
      try {
        const body = await response.json();
        if (typeof body?.detail === 'string') {
          detail = body.detail;
        } else if (Array.isArray(body?.detail)) {
          detail = body.detail.map((e: { msg?: string }) => e.msg ?? '').filter(Boolean).join(', ');
        }
      } catch {
        // ignore JSON parse failure
      }
      throw new LoopayApiError(response.status, detail);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      return (await response.json()) as T;
    }
    return (await response.text()) as unknown as T;
  }

  // Auth
  register(payload: { email: string; full_name: string; password: string }): Promise<AuthResponse> {
    return this.request<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  login(payload: { email: string; password: string }): Promise<AuthResponse> {
    return this.request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  demoLogin(): Promise<AuthResponse> {
    return this.request<AuthResponse>('/api/auth/demo', {
      method: 'POST',
    });
  }

  me(): Promise<User> {
    return this.request<User>('/api/auth/me');
  }

  logout(): Promise<{ ok: boolean }> {
    return this.request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  }

  getGoogleAuthStatus(): Promise<GoogleAuthStatus> {
    return this.request<GoogleAuthStatus>('/api/auth/google/status');
  }

  listGoogleAccounts(): Promise<ConnectedEmailAccount[]> {
    return this.request<ConnectedEmailAccount[]>('/api/auth/google/accounts');
  }

  getGoogleLinkUrl(params?: {
    returnTo?: string;
    openImport?: boolean;
  }): Promise<GoogleLinkUrlResponse> {
    const query = new URLSearchParams({ format: 'json' });
    if (params?.returnTo) query.set('return_to', params.returnTo);
    if (params?.openImport) query.set('open_import', '1');
    return this.request<GoogleLinkUrlResponse>(`/api/auth/google/link?${query.toString()}`);
  }

  deleteGoogleAccount(
    accountId: string,
    deleteSubscriptions = false
  ): Promise<DeleteGoogleAccountResponse> {
    const qs = deleteSubscriptions ? '?delete_subscriptions=true' : '?delete_subscriptions=false';
    return this.request<DeleteGoogleAccountResponse>(
      `/api/auth/google/accounts/${encodeURIComponent(accountId)}${qs}`,
      { method: 'DELETE' }
    );
  }

  // Workspaces
  listWorkspaces(): Promise<Workspace[]> {
    return this.request<Workspace[]>('/api/workspaces');
  }

  updateWorkspace(workspaceId: string, payload: WorkspaceUpdate): Promise<Workspace> {
    return this.request<Workspace>(`/api/workspaces/${workspaceId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  // Catalog
  listCatalog(params?: { q?: string; workspace_type?: WorkspaceType }): Promise<CatalogService[]> {
    const query = new URLSearchParams();
    if (params?.q) query.set('q', params.q);
    if (params?.workspace_type) query.set('workspace_type', params.workspace_type);
    const qs = query.toString();
    return this.request<CatalogService[]>(`/api/catalog${qs ? `?${qs}` : ''}`);
  }

  // Subscriptions
  listSubscriptions(params: {
    workspace_id: string;
    status?: SubscriptionStatus | 'all';
    category?: string;
    q?: string;
  }): Promise<Subscription[]> {
    const query = new URLSearchParams({ workspace_id: params.workspace_id });
    if (params.status && params.status !== 'all') query.set('status', params.status);
    if (params.category && params.category !== 'all') query.set('category', params.category);
    if (params.q) query.set('q', params.q);
    return this.request<Subscription[]>(`/api/subscriptions?${query.toString()}`);
  }

  createSubscription(payload: SubscriptionCreate): Promise<Subscription> {
    return this.request<Subscription>('/api/subscriptions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  bulkCreateSubscriptions(
    payload: BulkSubscriptionCreateRequest
  ): Promise<BulkSubscriptionCreateResponse> {
    return this.request<BulkSubscriptionCreateResponse>('/api/subscriptions/bulk', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  parseImportText(text: string): Promise<SmartImportParseResponse> {
    return this.request<SmartImportParseResponse>('/api/import/parse-text', {
      method: 'POST',
      body: JSON.stringify({ text }),
    });
  }

  parseImportFile(file: File): Promise<SmartImportParseResponse> {
    const formData = new FormData();
    formData.append('file', file);
    return this.request<SmartImportParseResponse>('/api/import/parse-file', {
      method: 'POST',
      body: formData,
    });
  }

  scanGmail(accountId?: string): Promise<SmartImportParseResponse> {
    const qs = accountId ? `?account_id=${encodeURIComponent(accountId)}` : '';
    return this.request<SmartImportParseResponse>(`/api/import/scan-gmail${qs}`, {
      method: 'POST',
    });
  }

  syncGmailIfStale(force = false): Promise<GmailSyncResponse> {
    const qs = force ? '?force=true' : '';
    return this.request<GmailSyncResponse>(`/api/import/sync-if-stale${qs}`, {
      method: 'POST',
    });
  }

  updateSubscription(id: string, payload: SubscriptionUpdate): Promise<Subscription> {
    return this.request<Subscription>(`/api/subscriptions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  deleteSubscription(id: string): Promise<void> {
    return this.request<void>(`/api/subscriptions/${id}`, {
      method: 'DELETE',
    });
  }

  convertTrial(
    id: string,
    payload: { billing_cycle: 'monthly' | 'yearly'; amount?: number; next_renewal_date?: string }
  ): Promise<Subscription> {
    return this.request<Subscription>(`/api/subscriptions/${id}/convert-trial`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  exportSubscriptions(workspaceId: string, format: 'json' | 'csv'): Promise<string> {
    return this.request<string>(
      `/api/subscriptions/export?workspace_id=${encodeURIComponent(workspaceId)}&format=${format}`
    );
  }

  importSubscriptions(
    workspaceId: string,
    payload: { subscriptions?: Array<Record<string, unknown>>; csv_content?: string }
  ): Promise<ImportResult> {
    return this.request<ImportResult>(
      `/api/subscriptions/import?workspace_id=${encodeURIComponent(workspaceId)}`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  }

  // Analytics
  getAnalyticsSummary(workspaceId: string): Promise<AnalyticsSummary> {
    return this.request<AnalyticsSummary>(
      `/api/analytics/summary?workspace_id=${encodeURIComponent(workspaceId)}`
    );
  }

  getPriceHikes(workspaceId: string): Promise<PriceHikesSummary> {
    return this.request<PriceHikesSummary>(
      `/api/analytics/price-hikes?workspace_id=${encodeURIComponent(workspaceId)}`
    );
  }

  getFxRates(): Promise<FxRates> {
    return this.request<FxRates>('/api/fx/rates');
  }

  // Feedback
  listFeedback(): Promise<FeedbackItem[]> {
    return this.request<FeedbackItem[]>('/api/feedback');
  }

  submitFeedback(payload: FeedbackCreate): Promise<FeedbackItem> {
    return this.request<FeedbackItem>('/api/feedback', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  // Notifications
  listNotifications(): Promise<NotificationsList> {
    return this.request<NotificationsList>('/api/notifications');
  }

  markNotificationRead(id: string): Promise<NotificationItem> {
    return this.request<NotificationItem>(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
    });
  }

  markAllNotificationsRead(): Promise<{ updated_count: number }> {
    return this.request<{ updated_count: number }>('/api/notifications/read-all', {
      method: 'PATCH',
    });
  }

  getNotificationPreferences(): Promise<NotificationPreferences> {
    return this.request<NotificationPreferences>('/api/notifications/preferences');
  }

  updateNotificationPreferences(
    payload: NotificationPreferencesUpdate
  ): Promise<NotificationPreferences> {
    return this.request<NotificationPreferences>('/api/notifications/preferences', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  registerDevicePushToken(payload: DevicePushTokenRegister): Promise<DevicePushTokenOut> {
    return this.request<DevicePushTokenOut>('/api/notifications/register-device', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  unregisterDevicePushToken(token: string): Promise<{ removed: boolean }> {
    return this.request<{ removed: boolean }>('/api/notifications/register-device', {
      method: 'DELETE',
      body: JSON.stringify({ token }),
    });
  }
}
