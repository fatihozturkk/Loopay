import {
  Building2,
  CalendarClock,
  ChevronRight,
  ExternalLink,
  Gift,
  Layers,
  Mail,
  Plus,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  formatCurrency,
  formatDateTR,
  formatDaysRemaining,
  formatTry,
  getCycleShortSuffix,
  type AnalyticsSummary,
  type Subscription,
  type SubscriptionStatus,
} from '@loopay/shared';
import { useAuth } from '../context/AuthContext';
import { AdBanner } from '../components/AdBanner';
import { DashboardLoopCard } from '../components/DashboardLoopCard';
import { PriceHikeBanner } from '../components/PriceHikeBanner';
import { ServiceLogo } from '../components/ServiceLogo';
import type { WebTab } from '../components/Sidebar';

const EDITORIAL_CHART_PALETTE = [
  '#0B5D47',
  '#4A8B76',
  '#C89B3C',
  '#5B6B73',
  '#8B7D6B',
  '#2F7A63',
  '#A68A5B',
  '#7B8A91',
];

function daysBadgeStyle(days: number, status?: SubscriptionStatus): string {
  if (status === 'trial' && days < 0) {
    return 'bg-[#FAF3E3] text-[#9A711D] ring-[#EFE0BC]';
  }
  if (days <= 0) {
    return 'bg-[#EAF3F0] text-[#0B5D47] ring-[#CBE0D8]';
  }
  if (days <= 3) {
    return 'bg-[#FAF3E3] text-[#9A711D] ring-[#EFE0BC]';
  }
  if (days <= 7) {
    return 'bg-[#EAF3F0] text-[#0B5D47] ring-[#CBE0D8]';
  }
  return 'bg-[#F4F1EA] text-[#64625D] ring-[#E7E3DA]';
}

export function DashboardPage({
  summary,
  subscriptions,
  onNavigate,
  onNavigatePriceHikes,
  onSelectSubscription,
  onOpenAddModal,
  onOpenGmailScan,
}: {
  summary: AnalyticsSummary | null;
  subscriptions: Subscription[];
  onNavigate: (tab: WebTab) => void;
  onNavigatePriceHikes?: () => void;
  onSelectSubscription: (sub: Subscription) => void;
  onOpenAddModal: () => void;
  onOpenGmailScan: () => void;
}) {
  const { activeWorkspace } = useAuth();
  const isBusiness = activeWorkspace?.type === 'business';

  const upcomingList = subscriptions
    .filter((s) => s.status === 'active' || s.status === 'trial')
    .sort((a, b) => a.days_until_renewal - b.days_until_renewal)
    .slice(0, 6);

  const totalCount =
    (summary?.active_count ?? 0) +
    (summary?.trial_count ?? 0) +
    (summary?.paused_count ?? 0) +
    (summary?.cancelled_count ?? 0);

  const hikeCount = summary?.price_hikes?.length ?? 0;

  const statusBars = [
    {
      label: 'Aktif',
      count: summary?.active_count ?? 0,
      color: 'bg-[#0B5D47]',
    },
    {
      label: 'Ücretsiz Deneme',
      count: summary?.trial_count ?? 0,
      color: 'bg-[#4A8B76]',
    },
    {
      label: 'Duraklatıldı',
      count: summary?.paused_count ?? 0,
      color: 'bg-[#C89B3C]',
    },
    {
      label: 'İptal Edildi',
      count: summary?.cancelled_count ?? 0,
      color: 'bg-[#96928A]',
    },
  ];

  const categoryBars = (summary?.by_category ?? []).map((c, idx) => ({
    label: c.category,
    value: c.monthly_total_try,
    percentage: c.percentage,
    color: EDITORIAL_CHART_PALETTE[idx % EDITORIAL_CHART_PALETTE.length],
  }));

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-extrabold tracking-tight text-[#141413]">
            {isBusiness ? 'Kurumsal Abonelik Özeti' : 'Şahsi Abonelik Özeti'}
          </h1>
          {isBusiness && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#CBE0D8] bg-[#EAF3F0] px-2.5 py-0.5 text-[11px] font-bold text-[#0B5D47]">
              <Building2 className="h-3 w-3" />
              {activeWorkspace?.ads_enabled ? 'Kurumsal Minimal' : 'Reklamsız Kurumsal'}
            </span>
          )}
        </div>

        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-2.5">
          <button
            type="button"
            onClick={onOpenGmailScan}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#CBE0D8] bg-white px-3.5 py-2 text-xs font-bold text-[#0B5D47] shadow-[0_1px_2px_rgba(20,20,19,0.04)] transition hover:bg-[#EAF3F0] sm:min-h-0"
          >
            <Mail className="h-3.5 w-3.5 shrink-0" />
            <span>Gmail&apos;den Tara</span>
          </button>
          <button
            type="button"
            onClick={onOpenAddModal}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#0B5D47] px-4 py-2 text-xs font-bold text-white shadow-[0_1px_2px_rgba(11,93,71,0.22)] transition hover:bg-[#084736] sm:min-h-0"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span>Abonelik Ekle</span>
          </button>
        </div>
      </div>

      {/* Zam Dedektörü Alert Strip */}
      <PriceHikeBanner
        count={hikeCount}
        totalAnnualImpactTry={summary?.total_annual_hike_impact_try ?? 0}
        onViewDetails={() =>
          onNavigatePriceHikes ? onNavigatePriceHikes() : onNavigate('insights')
        }
      />

      {/* Asymmetric Editorial Bento KPI Section */}
      <div className="grid gap-3 sm:gap-4 lg:grid-cols-12">
        {/* Hero KPI: Aylık Toplam Harcama */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#E7E3DA] bg-white p-4 shadow-card transition-all duration-150 hover:border-[#DDD8CE] sm:p-6 lg:col-span-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#64625D]">
                <span className="h-2 w-2 rounded-full bg-[#0B5D47]" />
                Aylık Toplam Harcama
              </span>
              <p className="tabular-nums mt-2 text-2xl font-extrabold tracking-tight text-[#141413] sm:mt-2.5 sm:text-[34px]">
                {formatTry(summary?.monthly_total_try ?? 0)}
              </p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#CBE0D8] bg-[#EAF3F0] text-[#0B5D47] sm:h-11 sm:w-11">
              <Wallet className="h-5 w-5" />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#F0ECE4] pt-3 text-xs sm:mt-5 sm:pt-3.5">
            <span className="text-[#64625D]">Yıllık tahmini gider</span>
            <span className="tabular-nums font-bold text-[#0B5D47]">
              {formatTry(summary?.annual_total_try ?? 0)} / yıl
            </span>
          </div>
        </div>

        {/* 3 Secondary Editorial KPIs */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:col-span-7">
          {/* Aktif Abonelikler */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#E7E3DA] bg-white p-3.5 shadow-card transition-all duration-150 hover:border-[#DDD8CE] sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#64625D]">
                  Aktif Abonelikler
                </p>
                <p className="tabular-nums mt-1.5 text-xl font-extrabold tracking-tight text-[#141413] sm:mt-2 sm:text-2xl">
                  {summary?.active_count ?? 0}
                </p>
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F4F1EA] text-[#141413] sm:h-9 sm:w-9">
                <Layers className="h-4 w-4" />
              </div>
            </div>
            <p className="tabular-nums mt-3 text-[11px] font-medium text-[#96928A] sm:mt-4">
              {summary?.paused_count ?? 0} duraklatıldı • {summary?.cancelled_count ?? 0} iptal
            </p>
          </div>

          {/* Yaklaşan Ödemeler (7 Gün) */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#E7E3DA] bg-white p-3.5 shadow-card transition-all duration-150 hover:border-[#DDD8CE] sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#64625D]">
                  Yaklaşan (7 Gün)
                </p>
                <p className="tabular-nums mt-1.5 text-xl font-extrabold tracking-tight text-[#141413] sm:mt-2 sm:text-2xl">
                  {formatTry(summary?.upcoming_7_days_total_try ?? 0)}
                </p>
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#CBE0D8] bg-[#EAF3F0] text-[#0B5D47] sm:h-9 sm:w-9">
                <CalendarClock className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-1.5 sm:mt-4">
              <span className="tabular-nums rounded-full bg-[#EAF3F0] px-2 py-0.5 text-[11px] font-bold text-[#0B5D47]">
                {summary?.upcoming_7_days_count ?? 0} ödeme
              </span>
              <span className="text-[11px] text-[#96928A]">yaklaşıyor</span>
            </div>
          </div>

          {/* Zam Etkisi (when hikes exist) or Ücretsiz Denemeler */}
          {hikeCount > 0 ? (
            <button
              type="button"
              onClick={() =>
                onNavigatePriceHikes ? onNavigatePriceHikes() : onNavigate('insights')
              }
              className="col-span-2 flex flex-col justify-between rounded-2xl border border-[#F6CFC8] bg-white p-3.5 text-left shadow-card transition-all duration-150 hover:bg-[#FDF0ED]/40 sm:col-span-1 sm:p-5"
            >
              <div className="flex w-full items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#64625D]">
                    Zam Etkisi
                  </p>
                  <p className="tabular-nums mt-1.5 text-xl font-extrabold tracking-tight text-[#D94832] sm:mt-2 sm:text-2xl">
                    +{formatTry(summary?.total_annual_hike_impact_try ?? 0)}
                  </p>
                </div>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#F6CFC8] bg-[#FDF0ED] text-[#D94832] sm:h-9 sm:w-9">
                  <TrendingUp className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 sm:mt-4">
                <span className="tabular-nums rounded-full bg-[#FDF0ED] px-2 py-0.5 text-[11px] font-bold text-[#D94832]">
                  {hikeCount} artış
                </span>
                <span className="text-[11px] font-medium text-[#64625D]">yıllık etki →</span>
              </div>
            </button>
          ) : (
            <div className="col-span-2 flex flex-col justify-between rounded-2xl border border-[#E7E3DA] bg-white p-3.5 shadow-card transition-all duration-150 hover:border-[#DDD8CE] sm:col-span-1 sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#64625D]">
                    Ücretsiz Denemeler
                  </p>
                  <p className="tabular-nums mt-1.5 text-xl font-extrabold tracking-tight text-[#141413] sm:mt-2 sm:text-2xl">
                    {summary?.trial_count ?? 0}
                  </p>
                </div>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F4F1EA] text-[#141413] sm:h-9 sm:w-9">
                  <Gift className="h-4 w-4" />
                </div>
              </div>
              <p className="tabular-nums mt-3 text-[11px] font-medium text-[#64625D] sm:mt-4">
                Deneme sonrası: {formatTry(summary?.post_trial_monthly_exposure_try ?? 0)} / ay
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Ad Banner only in Personal or explicitly enabled */}
      <AdBanner workspace={activeWorkspace} variant="inline" />

      {/* Main Content Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Stack: The Loop + Upcoming Renewals */}
        <div className="space-y-6 lg:col-span-7">
          <DashboardLoopCard
            subscriptions={subscriptions}
            monthlyTotalTry={summary?.monthly_total_try ?? 0}
            onSelectSubscription={onSelectSubscription}
          />

          {/* Upcoming Renewals */}
          <div className="rounded-2xl border border-[#E7E3DA] bg-white p-4 shadow-card sm:p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold tracking-tight text-[#141413]">
                Yaklaşan Ödemeler
              </h2>
              <p className="text-xs text-[#64625D]">
                Yenileme ve deneme bitiş tarihine göre sıralı
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('subscriptions')}
              className="shrink-0 text-xs font-bold text-[#0B5D47] hover:underline"
            >
              Tümünü Gör
            </button>
          </div>

          {upcomingList.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#DDD8CE] bg-[#FAF8F4] py-10 text-center text-sm text-[#64625D]">
              Henüz yaklaşan aktif abonelik veya deneme yok.
            </div>
          ) : (
            <div className="divide-y divide-[#F0ECE4]">
              {upcomingList.map((sub) => {
                const sc = Math.max(1, sub.shared_count ?? 1);
                const shareAmount = sub.amount / sc;
                return (
                  <div
                    key={sub.id}
                    onClick={() => onSelectSubscription(sub)}
                    className="group flex cursor-pointer flex-col gap-2 py-3.5 transition-all duration-150 hover:bg-[#FAF8F4] sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:rounded-xl sm:px-2.5"
                  >
                    <div className="flex items-start justify-between gap-3 sm:min-w-0 sm:flex-1 sm:items-center">
                      <div className="flex min-w-0 items-center gap-3">
                        <ServiceLogo
                          name={sub.service_name}
                          logoSlug={sub.logo_slug}
                          domain={sub.domain}
                          iconKey={sub.icon_key}
                          brandColor={sub.brand_color}
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-sm font-bold text-[#141413]">
                              {sub.service_name}
                            </p>
                            {sub.status === 'trial' && (
                              <span className="rounded-full bg-[#FAF3E3] px-2 py-0.5 text-[10px] font-bold text-[#9A711D]">
                                Deneme
                              </span>
                            )}
                            {sc > 1 && (
                              <span className="tabular-nums rounded-full bg-[#F4F1EA] px-2 py-0.5 text-[10px] font-semibold text-[#64625D] sm:hidden">
                                1/{sc} pay
                              </span>
                            )}
                          </div>
                          <p className="truncate text-xs text-[#64625D]">
                            {sub.category} • {sub.payment_label}
                          </p>
                          {sub.source_email && (
                            <span
                              title={`Kaynak mail: ${sub.source_email}`}
                              className="mt-1 inline-flex max-w-[200px] items-center gap-1 truncate rounded-full border border-[#E7E3DA] bg-[#FAF8F4] px-2 py-0.5 text-[10px] font-medium text-[#64625D]"
                            >
                              <Mail className="h-2.5 w-2.5 shrink-0 text-[#0B5D47]" />
                              <span className="truncate">{sub.source_email}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Mobile Price (Top Right) */}
                      <div className="shrink-0 text-right sm:hidden">
                        <p className="tabular-nums text-sm font-extrabold text-[#141413]">
                          {formatCurrency(shareAmount, sub.currency)}{' '}
                          <span className="text-xs font-medium text-[#96928A]">
                            {getCycleShortSuffix(sub.billing_cycle)}
                          </span>
                        </p>
                        {sub.currency !== 'TRY' && (
                          <p className="tabular-nums text-[11px] text-[#96928A]">
                            ≈ {formatTry(sub.amount_try)}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Mobile Bottom Row */}
                    <div className="flex items-center justify-between gap-2 pt-0.5 sm:hidden">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="tabular-nums text-xs font-semibold text-[#64625D]">
                          {formatDateTR(sub.next_renewal_date)}
                        </span>
                        <span
                          className={`tabular-nums inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ${daysBadgeStyle(
                            sub.days_until_renewal,
                            sub.status
                          )}`}
                        >
                          {formatDaysRemaining(sub.days_until_renewal, sub.status)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {sub.cancel_url && (
                          <a
                            href={sub.cancel_url}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            title="İptal / Yönetim Sayfasına Git"
                            className="rounded-lg p-1.5 text-[#96928A] transition hover:bg-[#EAF3F0] hover:text-[#0B5D47]"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                        <ChevronRight className="h-4 w-4 text-[#C7C2B8]" />
                      </div>
                    </div>

                    {/* Desktop Right Side */}
                    <div className="hidden text-right sm:block">
                      <p className="tabular-nums text-xs font-semibold text-[#64625D]">
                        {formatDateTR(sub.next_renewal_date)}
                      </p>
                      <span
                        className={`tabular-nums mt-0.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ${daysBadgeStyle(
                          sub.days_until_renewal,
                          sub.status
                        )}`}
                      >
                        {formatDaysRemaining(sub.days_until_renewal, sub.status)}
                      </span>
                    </div>

                    <div className="hidden items-center gap-2 sm:flex">
                      <div className="text-right">
                        <p className="tabular-nums text-sm font-extrabold text-[#141413]">
                          {formatCurrency(shareAmount, sub.currency)}{' '}
                          <span className="text-xs font-medium text-[#96928A]">
                            {getCycleShortSuffix(sub.billing_cycle)}
                          </span>
                        </p>
                        {sc > 1 && (
                          <p className="tabular-nums text-[11px] font-medium text-[#64625D]">
                            Toplam {formatCurrency(sub.amount, sub.currency)} • {sc} kişi
                          </p>
                        )}
                        {sub.currency !== 'TRY' && (
                          <p className="tabular-nums text-[11px] text-[#96928A]">
                            ≈ {formatTry(sub.amount_try)}
                          </p>
                        )}
                      </div>
                      {sub.cancel_url && (
                        <a
                          href={sub.cancel_url}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          title="İptal / Yönetim Sayfasına Git"
                          className="rounded-lg p-1.5 text-[#96928A] transition hover:bg-[#EAF3F0] hover:text-[#0B5D47]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                      <ChevronRight className="h-4 w-4 text-[#C7C2B8] group-hover:text-[#64625D]" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          </div>
        </div>

        {/* Category Breakdown + Status Distribution */}
        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-2xl border border-[#E7E3DA] bg-white p-5 shadow-card">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold tracking-tight text-[#141413]">
                Kategoriye Göre Harcama
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('insights')}
                className="text-xs font-bold text-[#0B5D47] hover:underline"
              >
                Detaylı Analiz
              </button>
            </div>
            {categoryBars.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#64625D]">
                Henüz aktif harcama verisi yok.
              </p>
            ) : (
              <div className="space-y-3.5">
                {categoryBars.map((item) => {
                  const barWidth = Math.max(
                    item.percentage > 0 ? 4 : 0,
                    Math.min(100, item.percentage)
                  );
                  return (
                    <div key={item.label}>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="truncate font-semibold text-[#141413]">
                            {item.label}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2.5">
                          <span className="tabular-nums font-bold text-[#141413]">
                            {formatTry(item.value)}
                          </span>
                          <span className="tabular-nums w-9 text-right font-semibold text-[#64625D]">
                            %{item.percentage.toFixed(0)}
                          </span>
                        </div>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#EFECE6]">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${barWidth}%`,
                            backgroundColor: item.color,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#E7E3DA] bg-white p-5 shadow-card">
            <h2 className="mb-4 text-base font-bold tracking-tight text-[#141413]">
              Abonelik Durum Dağılımı
            </h2>
            <div className="space-y-3">
              {statusBars.map((bar) => {
                const widthPct =
                  totalCount > 0 ? Math.max(bar.count > 0 ? 12 : 0, (bar.count / totalCount) * 100) : 0;
                return (
                  <div key={bar.label} className="grid grid-cols-12 items-center gap-3 text-xs">
                    <span className="col-span-4 font-semibold text-[#64625D]">
                      {bar.label}
                    </span>
                    <div className="col-span-7 h-2.5 overflow-hidden rounded-full bg-[#F4F1EA]">
                      <div
                        className={`h-full rounded-full ${bar.color}`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                    <span className="tabular-nums col-span-1 text-right font-bold text-[#141413]">
                      {bar.count}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
