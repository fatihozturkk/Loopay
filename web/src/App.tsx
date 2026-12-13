import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Calendar,
  Gift,
  LayoutDashboard,
  Layers,
  Settings,
} from 'lucide-react';
import type { AnalyticsSummary, FxRates, NotificationItem, Subscription } from '@loopay/shared';
import { AddSubscriptionModal, type AddModalTab } from './components/AddSubscriptionModal';
import { EditSubscriptionModal } from './components/EditSubscriptionModal';
import { Sidebar, type WebTab } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider, useToast } from './context/ToastContext';
import {
  GMAIL_PERMISSION_MISSING_MESSAGE,
  formatGmailScanError,
  isGmailPermissionError,
} from './lib/gmailErrors';
import { AuthPage } from './pages/AuthPage';
import { CalendarPage } from './pages/CalendarPage';
import { DashboardPage } from './pages/DashboardPage';
import { InsightsPage } from './pages/InsightsPage';
import { LandingPage } from './pages/LandingPage';
import { SettingsPage } from './pages/SettingsPage';
import { SubscriptionsPage } from './pages/SubscriptionsPage';
import { TrialsPage } from './pages/TrialsPage';

const MOBILE_NAV: Array<{ id: WebTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Özet', icon: LayoutDashboard },
  { id: 'subscriptions', label: 'Abonelik', icon: Layers },
  { id: 'calendar', label: 'Takvim', icon: Calendar },
  { id: 'trials', label: 'Deneme', icon: Gift },
  { id: 'insights', label: 'Analiz', icon: BarChart3 },
  { id: 'settings', label: 'Ayarlar', icon: Settings },
];

function LoopayShell() {
  const {
    api,
    user,
    activeWorkspace,
    loading,
    oauthError,
    gmailScopeMissing,
    linkedGmailNotice,
    setGmailScopeMissing,
    clearLinkedGmailNotice,
    refreshConnectedAccounts,
    pendingOpenSmartImport,
    clearPendingOpenSmartImport,
  } = useAuth();
  const { showToast } = useToast();

  const [route, setRoute] = useState(() => ({
    pathname: window.location.pathname,
    search: window.location.search,
  }));

  useEffect(() => {
    const onPopState = () => {
      setRoute({
        pathname: window.location.pathname,
        search: window.location.search,
      });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = useCallback((to: string, replace = false) => {
    const targetUrl = new URL(to, window.location.origin);
    const nextPathname = targetUrl.pathname;
    const nextSearch = targetUrl.search;
    if (
      window.location.pathname === nextPathname &&
      window.location.search === nextSearch
    ) {
      return;
    }
    if (replace) {
      window.history.replaceState(null, '', nextPathname + nextSearch);
    } else {
      window.history.pushState(null, '', nextPathname + nextSearch);
      window.scrollTo({ top: 0 });
    }
    setRoute({ pathname: nextPathname, search: nextSearch });
  }, []);

  const [activeTab, setActiveTab] = useState<WebTab>('overview');
  const [insightsScrollTarget, setInsightsScrollTarget] = useState<'zam-dedektoru' | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [syncingGmail, setSyncingGmail] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [fxRates, setFxRates] = useState<FxRates | null>(null);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addModalTab, setAddModalTab] = useState<AddModalTab>('quick');
  const [editingSub, setEditingSub] = useState<Subscription | null>(null);
  const autoSyncedUserRef = useRef<string | null>(null);
  const scopeWarningShownRef = useRef<boolean>(false);

  useEffect(() => {
    if (user && pendingOpenSmartImport) {
      setAddModalTab('smart_import');
      setAddModalOpen(true);
      clearPendingOpenSmartImport();
    }
  }, [user, pendingOpenSmartImport, clearPendingOpenSmartImport]);

  useEffect(() => {
    if (!user || !gmailScopeMissing) {
      scopeWarningShownRef.current = false;
      return;
    }
    if (!scopeWarningShownRef.current) {
      scopeWarningShownRef.current = true;
      showToast(GMAIL_PERMISSION_MISSING_MESSAGE, 'error');
    }
  }, [user, gmailScopeMissing, showToast]);

  useEffect(() => {
    if (!user || !linkedGmailNotice) return;
    if (!gmailScopeMissing) {
      showToast('Gmail hesabı başarıyla bağlandı.');
    }
    clearLinkedGmailNotice();
  }, [user, linkedGmailNotice, gmailScopeMissing, clearLinkedGmailNotice, showToast]);

  const refreshNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const res = await api.listNotifications();
      setNotifications(res.items);
      setUnreadCount(res.unread_count);
    } catch {
      // Keep UI quiet if background notification fetch fails
    }
  }, [api, user]);

  const refreshData = useCallback(async () => {
    if (!activeWorkspace) return;
    try {
      const [subs, sum] = await Promise.all([
        api.listSubscriptions({ workspace_id: activeWorkspace.id }),
        api.getAnalyticsSummary(activeWorkspace.id),
      ]);
      setSubscriptions(subs);
      setSummary(sum);
      void refreshNotifications();
      void refreshConnectedAccounts().catch(() => {});
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Veriler yüklenirken bir hata oluştu.',
        'error'
      );
    }
  }, [activeWorkspace, api, refreshConnectedAccounts, refreshNotifications, showToast]);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      setLastSyncAt(null);
      setFxRates(null);
      autoSyncedUserRef.current = null;
      return;
    }
    setLastSyncAt(user.last_gmail_sync_at ?? null);
    void refreshNotifications();
    api
      .getFxRates()
      .then(setFxRates)
      .catch(() => {});
  }, [user, refreshNotifications, api]);

  // Silent background Gmail check on dashboard load when Google is connected
  useEffect(() => {
    if (!user?.id || !user.gmail_connected) return;
    if (autoSyncedUserRef.current === user.id) return;
    autoSyncedUserRef.current = user.id;

    api
      .syncGmailIfStale(false)
      .then((res) => {
        if (res.last_gmail_sync_at) {
          setLastSyncAt(res.last_gmail_sync_at);
        }
        if (res.synced && res.hikes_detected > 0) {
          void refreshData();
          void refreshNotifications();
          showToast(`Zam Dedektörü: ${res.hikes_detected} abonelikte yeni fiyat artışı tespit edildi.`);
        } else if (res.synced) {
          void refreshNotifications();
        }
      })
      .catch(() => {});
  }, [user?.id, user?.gmail_connected, api, refreshData, refreshNotifications, showToast]);

  const handleManualGmailSync = useCallback(async () => {
    setSyncingGmail(true);
    try {
      const res = await api.syncGmailIfStale(true);
      if (res.last_gmail_sync_at) {
        setLastSyncAt(res.last_gmail_sync_at);
      }
      await Promise.all([refreshNotifications(), refreshData()]);
      if (res.hikes_detected > 0) {
        showToast(`${res.hikes_detected} yeni fiyat artışı tespit edildi.`);
      } else {
        showToast('Son 30 günlük satın almalar kontrol edildi, yeni zam bulunamadı.');
      }
    } catch (err) {
      if (isGmailPermissionError(err)) {
        setGmailScopeMissing(true);
        setAddModalTab('smart_import');
        setAddModalOpen(true);
      }
      showToast(formatGmailScanError(err, 'Gmail kontrolü başarısız.'), 'error');
    } finally {
      setSyncingGmail(false);
    }
  }, [api, refreshNotifications, refreshData, setGmailScopeMissing, showToast]);

  const navigateToPriceHikes = useCallback(() => {
    setInsightsScrollTarget('zam-dedektoru');
    setActiveTab('insights');
  }, []);

  const handleMarkNotificationRead = useCallback(
    async (notif: NotificationItem) => {
      if (!notif.is_read) {
        setNotifications((prev) =>
          prev.map((item) => (item.id === notif.id ? { ...item, is_read: true } : item))
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));
        try {
          await api.markNotificationRead(notif.id);
        } catch {
          void refreshNotifications();
        }
      }
      const targetRoute = notif.target_route;
      if (targetRoute === '/trials' || notif.type === 'trial_ending') {
        setActiveTab('trials');
        return;
      }
      if (targetRoute === '/insights#zam-dedektoru') {
        navigateToPriceHikes();
        return;
      }
      if (targetRoute === '/insights' || notif.type === 'price_hike') {
        setActiveTab('insights');
        return;
      }
      if (targetRoute === '/subscriptions' || notif.type === 'virtual_card_limit') {
        setActiveTab('subscriptions');
        return;
      }
      if (targetRoute === '/calendar' || notif.type === 'weekly_summary') {
        setActiveTab('calendar');
        return;
      }
      if (notif.subscription_id) {
        const target = subscriptions.find((s) => s.id === notif.subscription_id);
        if (target) {
          setEditingSub(target);
        }
      }
    },
    [api, navigateToPriceHikes, refreshNotifications, subscriptions]
  );

  const handleMarkAllNotificationsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((item) => ({ ...item, is_read: true })));
    setUnreadCount(0);
    try {
      await api.markAllNotificationsRead();
    } catch {
      void refreshNotifications();
    }
  }, [api, refreshNotifications]);

  const upcoming7Days = useMemo(
    () =>
      subscriptions.filter(
        (s) =>
          (s.status === 'active' || s.status === 'trial') &&
          s.days_until_renewal >= 0 &&
          s.days_until_renewal <= 7
      ),
    [subscriptions]
  );

  const activeFxRates = summary?.exchange_rates ?? fxRates;
  const openAddModal = useCallback(() => {
    setAddModalTab('quick');
    setAddModalOpen(true);
  }, []);
  const openGmailScanModal = useCallback(() => {
    setAddModalTab('smart_import');
    setAddModalOpen(true);
  }, []);

  useEffect(() => {
    if (loading) return;
    if (user) {
      if (route.pathname === '/' || route.pathname === '/login' || route.pathname === '/register') {
        navigateTo('/app', true);
      }
      return;
    }
    if (oauthError && route.pathname !== '/login') {
      navigateTo('/login', true);
      return;
    }
    if (route.pathname === '/app') {
      navigateTo('/', true);
    }
  }, [loading, user, oauthError, route.pathname, navigateTo]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F5F0]">
        <div className="flex items-center gap-2.5 rounded-2xl border border-[#E7E3DA] bg-white px-5 py-3 text-sm font-semibold text-[#141413] shadow-card">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#0B5D47]" />
          Loopay yükleniyor...
        </div>
      </div>
    );
  }

  if (!user) {
    if (route.pathname === '/login' || route.pathname === '/register') {
      const params = new URLSearchParams(route.search);
      const initialMode =
        route.pathname === '/register' || params.get('mode') === 'register'
          ? 'register'
          : 'login';
      return (
        <AuthPage
          initialMode={initialMode}
          onNavigateHome={() => navigateTo('/')}
        />
      );
    }
    return (
      <LandingPage
        onGoLogin={() => navigateTo('/login')}
        onGoRegister={() => navigateTo('/login?mode=register')}
      />
    );
  }

  return (
    <div className="flex min-h-screen overflow-x-clip bg-[#F7F5F0] text-[#141413]">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        trialCount={summary?.trial_count ?? 0}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          searchQuery={searchQuery}
          onSearchChange={(q) => {
            setSearchQuery(q);
            if (q.trim() && activeTab === 'overview') {
              setActiveTab('subscriptions');
            }
          }}
          onOpenAddModal={() => {
            setAddModalTab('quick');
            setAddModalOpen(true);
          }}
          exchangeRates={activeFxRates}
          upcoming7Days={upcoming7Days}
          onSelectSubscription={setEditingSub}
          notifications={notifications}
          unreadCount={unreadCount}
          syncingGmail={syncingGmail}
          onManualSync={handleManualGmailSync}
          onMarkNotificationRead={handleMarkNotificationRead}
          onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-3.5 py-4 pb-24 sm:px-6 sm:py-6 lg:pb-10">
          {activeTab === 'overview' && (
            <DashboardPage
              summary={summary}
              subscriptions={subscriptions}
              onNavigate={setActiveTab}
              onNavigatePriceHikes={navigateToPriceHikes}
              onSelectSubscription={setEditingSub}
              onOpenAddModal={openAddModal}
              onOpenGmailScan={openGmailScanModal}
            />
          )}
          {activeTab === 'subscriptions' && (
            <SubscriptionsPage
              subscriptions={subscriptions}
              globalSearch={searchQuery}
              priceHikeCount={summary?.price_hikes?.length ?? 0}
              totalAnnualHikeImpactTry={summary?.total_annual_hike_impact_try ?? 0}
              onNavigateInsights={navigateToPriceHikes}
              onSelectSubscription={setEditingSub}
              onRefresh={refreshData}
              onOpenAddModal={openAddModal}
              onOpenGmailScan={openGmailScanModal}
            />
          )}
          {activeTab === 'calendar' && (
            <CalendarPage
              subscriptions={subscriptions}
              onSelectSubscription={setEditingSub}
            />
          )}
          {activeTab === 'trials' && (
            <TrialsPage
              subscriptions={subscriptions}
              onSelectSubscription={setEditingSub}
              onRefresh={refreshData}
            />
          )}
          {activeTab === 'insights' && (
            <InsightsPage
              summary={summary}
              onOpenAddModal={openAddModal}
              onOpenGmailScan={openGmailScanModal}
              scrollTarget={insightsScrollTarget}
              onScrollTargetHandled={() => setInsightsScrollTarget(null)}
            />
          )}
          {activeTab === 'settings' && (
            <SettingsPage
              onRefresh={refreshData}
              onNotificationsChanged={refreshNotifications}
              lastGmailSyncAt={lastSyncAt}
              syncingGmail={syncingGmail}
              onManualSync={handleManualGmailSync}
              onOpenGmailScan={openGmailScanModal}
            />
          )}
        </main>
      </div>

      {/* Responsive bottom nav for narrow screens */}
      <nav
        aria-label="Mobil Navigasyon"
        className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around gap-0.5 border-t border-[#E7E3DA] bg-white/95 px-1 pt-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden"
      >
        {MOBILE_NAV.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const trialBadge = item.id === 'trials' ? (summary?.trial_count ?? 0) : 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`relative flex min-h-[48px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-bold transition ${
                active
                  ? 'bg-[#EAF3F0] text-[#0B5D47]'
                  : 'text-[#96928A] hover:text-[#64625D]'
              }`}
            >
              <div className="relative">
                <Icon className="h-4 w-4 shrink-0" />
                {trialBadge > 0 && (
                  <span className="tabular-nums absolute -right-2.5 -top-1.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[#0B5D47] px-1 text-[9px] font-extrabold text-white">
                    {trialBadge}
                  </span>
                )}
              </div>
              <span className="max-w-full truncate leading-none">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <AddSubscriptionModal
        open={addModalOpen}
        initialTab={addModalTab}
        onClose={() => setAddModalOpen(false)}
        onCreated={refreshData}
      />

      <EditSubscriptionModal
        subscription={editingSub}
        onClose={() => setEditingSub(null)}
        onSaved={refreshData}
      />
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <LoopayShell />
      </AuthProvider>
    </ToastProvider>
  );
}
