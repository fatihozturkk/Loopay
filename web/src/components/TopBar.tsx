import { useState } from 'react';
import {
  Bell,
  Building2,
  CalendarClock,
  CheckCheck,
  CreditCard,
  Gift,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  TrendingUp,
  User as UserIcon,
} from 'lucide-react';
import {
  formatDaysRemaining,
  formatTry,
  type ExchangeRates,
  type FxRates,
  type NotificationItem,
  type Subscription,
} from '@loopay/shared';
import { useAuth } from '../context/AuthContext';
import { LoopayLogo } from './LoopayLogo';
import { ServiceLogo } from './ServiceLogo';

function formatRelativeTimeTR(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Az önce';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} dk önce`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} sa önce`;
  const days = Math.floor(hours / 24);
  return `${days} gün önce`;
}

function formatRateTR(val: number): string {
  return val.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function TopBar({
  searchQuery,
  onSearchChange,
  onOpenAddModal,
  exchangeRates = null,
  upcoming7Days,
  onSelectSubscription,
  notifications = [],
  unreadCount = 0,
  syncingGmail = false,
  onManualSync,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
}: {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenAddModal: () => void;
  exchangeRates?: ExchangeRates | FxRates | null;
  upcoming7Days: Subscription[];
  onSelectSubscription: (sub: Subscription) => void;
  notifications?: NotificationItem[];
  unreadCount?: number;
  syncingGmail?: boolean;
  onManualSync?: () => Promise<void> | void;
  onMarkNotificationRead?: (notif: NotificationItem) => Promise<void> | void;
  onMarkAllNotificationsRead?: () => Promise<void> | void;
}) {
  const {
    user,
    activeWorkspaceType,
    setActiveWorkspaceType,
    logout,
  } = useAuth();
  const [notifOpen, setNotifOpen] = useState(false);

  const hasUnreadHike = notifications.some(
    (n) => !n.is_read && n.type === 'price_hike'
  );

  const renderNotificationBell = (isMobile: boolean) => (
    <div className="relative">
      <button
        type="button"
        onClick={() => setNotifOpen((prev) => !prev)}
        title="Bildirimler"
        className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E7E3DA] bg-white text-[#141413] shadow-[0_1px_2px_rgba(20,20,19,0.03)] transition hover:bg-[#FAF8F4]"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span
            className={`tabular-nums absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-extrabold text-white ring-2 ring-[#F7F5F0] ${
              hasUnreadHike ? 'bg-[#D94832]' : 'bg-[#0B5D47]'
            }`}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {notifOpen && (
        <>
          <div
            className="fixed inset-0 z-10"
            onClick={() => setNotifOpen(false)}
            aria-hidden="true"
          />
          <div
            className={
              isMobile
                ? 'fixed inset-x-3 top-[106px] z-40 w-auto max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl border border-[#E7E3DA] bg-white shadow-elevated'
                : 'absolute right-0 z-20 mt-2 w-96 overflow-hidden rounded-2xl border border-[#E7E3DA] bg-white shadow-elevated'
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0ECE4] px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold text-[#141413]">
                  Bildirimler
                </span>
                {unreadCount > 0 && (
                  <span
                    className={`tabular-nums rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                      hasUnreadHike
                        ? 'border-[#F6CFC8] bg-[#FDF0ED] text-[#D94832]'
                        : 'border-[#CBE0D8] bg-[#EAF3F0] text-[#0B5D47]'
                    }`}
                  >
                    {unreadCount} okunmamış
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {user?.gmail_connected && onManualSync && (
                  <button
                    type="button"
                    disabled={syncingGmail}
                    onClick={() => void onManualSync()}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#CBE0D8] bg-[#EAF3F0] px-2 py-1 text-[11px] font-bold text-[#0B5D47] transition hover:bg-[#DCECE6] disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${syncingGmail ? 'animate-spin' : ''}`}
                    />
                    <span className="hidden sm:inline">
                      {syncingGmail ? 'Kontrol...' : 'Şimdi Kontrol Et'}
                    </span>
                  </button>
                )}
                {unreadCount > 0 && onMarkAllNotificationsRead && (
                  <button
                    type="button"
                    onClick={() => void onMarkAllNotificationsRead()}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-[#0B5D47] transition hover:bg-[#EAF3F0]"
                  >
                    <CheckCheck className="h-3.5 w-3.5 shrink-0" />
                    <span>Tümünü okundu işaretle</span>
                  </button>
                )}
              </div>
            </div>

            <div className="scrollbar-thin max-h-72 overflow-y-auto p-2">
              {notifications.length === 0 ? (
                <p className="px-3 py-6 text-center text-xs text-[#64625D]">
                  Yeni bildirim yok. Abonelikleriniz takipte.
                </p>
              ) : (
                <div className="space-y-1">
                  {notifications.map((notif) => {
                    const isHike = notif.type === 'price_hike';
                    const isTrial = notif.type === 'trial_ending';
                    const isVcard = notif.type === 'virtual_card_limit';
                    const isWeekly = notif.type === 'weekly_summary';
                    const isAlertAmber = isTrial || isVcard;
                    const displayBody = notif.body || notif.message;

                    const unreadCardTone = isHike
                      ? 'border-[#F6CFC8] bg-[#FDF0ED]/70 hover:bg-[#FDF0ED]'
                      : isAlertAmber
                        ? 'border-[#EFE0BC] bg-[#FAF3E3]/70 hover:bg-[#FAF3E3]'
                        : 'border-[#CBE0D8] bg-[#EAF3F0]/50 hover:bg-[#EAF3F0]/85';

                    const iconTone = isHike
                      ? 'bg-[#FDF0ED] text-[#D94832]'
                      : isAlertAmber
                        ? 'bg-[#FAF3E3] text-[#9A711D]'
                        : 'bg-[#EAF3F0] text-[#0B5D47]';

                    const dotTone = isHike
                      ? 'bg-[#D94832]'
                      : isAlertAmber
                        ? 'bg-[#C89B3C]'
                        : 'bg-[#0B5D47]';

                    return (
                      <button
                        key={notif.id}
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          void onMarkNotificationRead?.(notif);
                        }}
                        className={`flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${
                          !notif.is_read
                            ? unreadCardTone
                            : 'border-transparent hover:bg-[#FAF8F4]'
                        }`}
                      >
                        <div
                          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${iconTone}`}
                        >
                          {isHike ? (
                            <TrendingUp className="h-3.5 w-3.5" />
                          ) : isTrial ? (
                            <Gift className="h-3.5 w-3.5" />
                          ) : isVcard ? (
                            <CreditCard className="h-3.5 w-3.5" />
                          ) : isWeekly ? (
                            <CalendarClock className="h-3.5 w-3.5" />
                          ) : (
                            <Bell className="h-3.5 w-3.5" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="truncate text-xs font-bold text-[#141413]">
                              {notif.title}
                            </p>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <span className="tabular-nums text-[10px] text-[#96928A]">
                                {formatRelativeTimeTR(notif.created_at)}
                              </span>
                              {!notif.is_read && (
                                <span className={`h-2 w-2 rounded-full ${dotTone}`} />
                              )}
                            </div>
                          </div>
                          <p className="tabular-nums mt-0.5 text-[11px] leading-relaxed font-medium text-[#64625D]">
                            {displayBody}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {upcoming7Days.length > 0 && (
              <div className="border-t border-[#F0ECE4] bg-[#FAF8F4] px-3 py-2.5">
                <div className="mb-1.5 flex items-center justify-between px-1">
                  <span className="text-[11px] font-bold text-[#64625D]">
                    7 Gün İçinde Yaklaşanlar
                  </span>
                  <span className="tabular-nums text-[11px] font-bold text-[#0B5D47]">
                    {upcoming7Days.length} kayıt
                  </span>
                </div>
                <div className="scrollbar-thin max-h-36 space-y-1 overflow-y-auto pr-1">
                  {upcoming7Days.slice(0, 4).map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        onSelectSubscription(sub);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left transition hover:bg-white"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <ServiceLogo
                          name={sub.service_name}
                          logoSlug={sub.logo_slug}
                          domain={sub.domain}
                          iconKey={sub.icon_key}
                          brandColor={sub.brand_color}
                          size="sm"
                        />
                        <span className="truncate text-[11px] font-semibold text-[#141413]">
                          {sub.service_name}
                        </span>
                      </div>
                      <span className="tabular-nums shrink-0 text-[11px] font-bold text-[#0B5D47]">
                        {formatDaysRemaining(sub.days_until_renewal, sub.status)} •{' '}
                        {formatTry(sub.amount_try)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );

  return (
    <header className="sticky top-0 z-30 border-b border-[#E7E3DA] bg-[#F7F5F0]/95 px-3.5 py-2.5 backdrop-blur-md md:bg-[#F7F5F0]/90 md:px-6 md:py-3">
      {/* Mobile Two-Row Header (< 768px) */}
      <div className="flex flex-col gap-2.5 md:hidden">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 shrink-0">
            <LoopayLogo size={28} compact variant="emerald" />
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onOpenAddModal}
              aria-label="Abonelik Ekle"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0B5D47] text-white shadow-[0_1px_2px_rgba(11,93,71,0.2)] transition hover:bg-[#084736]"
            >
              <Plus className="h-4 w-4" />
            </button>

            {renderNotificationBell(true)}
          </div>
        </div>

        <div
          className="grid h-9 w-full grid-cols-2 rounded-xl border border-[#E2DDD3] bg-[#EBE7DF] p-0.5"
          role="group"
          aria-label="Çalışma Alanı Seçici"
        >
          <button
            type="button"
            onClick={() => setActiveWorkspaceType('personal')}
            className={`inline-flex h-full items-center justify-center gap-1.5 rounded-[10px] text-xs font-bold transition ${
              activeWorkspaceType === 'personal'
                ? 'bg-white text-[#141413] shadow-[0_1px_2px_rgba(20,20,19,0.08)]'
                : 'text-[#64625D] hover:text-[#141413]'
            }`}
          >
            <UserIcon className="h-3.5 w-3.5" />
            Şahsi
          </button>
          <button
            type="button"
            onClick={() => setActiveWorkspaceType('business')}
            className={`inline-flex h-full items-center justify-center gap-1.5 rounded-[10px] text-xs font-bold transition ${
              activeWorkspaceType === 'business'
                ? 'bg-white text-[#141413] shadow-[0_1px_2px_rgba(20,20,19,0.08)]'
                : 'text-[#64625D] hover:text-[#141413]'
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            Kurumsal
          </button>
        </div>
      </div>

      {/* Desktop Header (>= 768px, unchanged) */}
      <div className="hidden md:flex md:items-center md:justify-between md:gap-3">
        <div className="flex items-center gap-3">
          <div className="lg:hidden">
            <LoopayLogo size={30} compact variant="emerald" />
          </div>

          {/* Şahsi / Kurumsal Segmented Switcher */}
          <div
            className="inline-flex rounded-xl border border-[#E2DDD3] bg-[#EBE7DF] p-1"
            role="group"
            aria-label="Çalışma Alanı Seçici"
          >
            <button
              type="button"
              onClick={() => setActiveWorkspaceType('personal')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                activeWorkspaceType === 'personal'
                  ? 'bg-white text-[#141413] shadow-[0_1px_2px_rgba(20,20,19,0.08)]'
                  : 'text-[#64625D] hover:text-[#141413]'
              }`}
            >
              <UserIcon className="h-3.5 w-3.5" />
              Şahsi
            </button>
            <button
              type="button"
              onClick={() => setActiveWorkspaceType('business')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                activeWorkspaceType === 'business'
                  ? 'bg-white text-[#141413] shadow-[0_1px_2px_rgba(20,20,19,0.08)]'
                  : 'text-[#64625D] hover:text-[#141413]'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              Kurumsal
            </button>
          </div>

          <div className="relative hidden lg:block lg:w-56 xl:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#96928A]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Abonelik, kategori veya kart ara..."
              className="w-full rounded-xl border border-[#E7E3DA] bg-white py-2 pl-9 pr-3 text-xs font-medium text-[#141413] placeholder:text-[#96928A] outline-none transition focus:border-[#0B5D47] focus:ring-2 focus:ring-[#0B5D47]/15"
            />
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Compact Live FX Pill */}
          {exchangeRates && (
            <div
              title={[
                exchangeRates.GBP ? `1 GBP = ₺${formatRateTR(exchangeRates.GBP)}` : null,
                exchangeRates.source === 'fallback' ? 'Yedek kur' : 'Canlı kur',
              ]
                .filter(Boolean)
                .join(' • ')}
              className="tabular-nums hidden shrink-0 items-center gap-1.5 rounded-xl border border-[#E7E3DA] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#64625D] shadow-[0_1px_2px_rgba(20,20,19,0.03)] md:inline-flex"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  exchangeRates.source === 'fallback' ? 'bg-[#C89B3C]' : 'bg-[#0B5D47]'
                }`}
              />
              <span>
                1 USD = ₺{formatRateTR(exchangeRates.USD)} • 1 EUR = ₺{formatRateTR(exchangeRates.EUR)}
              </span>
            </div>
          )}

          {renderNotificationBell(false)}

          <div className="flex items-center gap-2.5 border-l border-[#E7E3DA] pl-3">
            {user?.picture ? (
              <img
                src={user.picture}
                alt={user.full_name}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                  const fallback = e.currentTarget.nextElementSibling as HTMLElement | null;
                  if (fallback) fallback.style.display = 'flex';
                }}
                className="h-8 w-8 rounded-full border border-[#E7E3DA] object-cover"
              />
            ) : null}
            <div
              style={{ display: user?.picture ? 'none' : 'flex' }}
              className="h-8 w-8 items-center justify-center rounded-full bg-[#0B5D47] text-xs font-bold text-white"
            >
              {user?.full_name?.[0]?.toUpperCase() ?? 'L'}
            </div>
            <div className="min-w-0 text-left leading-tight">
              <div className="flex items-center gap-1.5">
                <p className="max-w-[130px] truncate text-xs font-semibold text-[#141413]">
                  {user?.full_name}
                </p>
                {user?.gmail_connected && (
                  <span
                    title="Gmail bağlantısı aktif (salt okunur)"
                    className="shrink-0 rounded-full bg-[#EAF3F0] px-1.5 py-0.5 text-[9px] font-bold text-[#0B5D47]"
                  >
                    Gmail
                  </span>
                )}
              </div>
              <p className="max-w-[130px] truncate text-[10px] text-[#96928A]">{user?.email}</p>
            </div>
            <button
              type="button"
              onClick={logout}
              title="Çıkış Yap"
              className="ml-1 rounded-lg p-1.5 text-[#96928A] transition hover:bg-[#EBE7DF]/70 hover:text-[#141413]"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
