import { useEffect, useRef, useState } from 'react';
import { Mail, Plus, ShieldCheck, TrendingUp } from 'lucide-react';
import {
  formatCurrency,
  formatDateTR,
  formatTry,
  getCycleLabel,
  type AnalyticsSummary,
} from '@loopay/shared';
import { DonutChart } from '../components/DonutChart';
import { ServiceLogo } from '../components/ServiceLogo';
import { TrendBarChart } from '../components/TrendBarChart';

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

const CYCLE_COLORS: Record<string, string> = {
  monthly: '#0B5D47',
  yearly: '#C89B3C',
  trial: '#4A8B76',
};

export function InsightsPage({
  summary,
  onOpenAddModal,
  onOpenGmailScan,
  scrollTarget,
  onScrollTargetHandled,
}: {
  summary: AnalyticsSummary | null;
  onOpenAddModal: () => void;
  onOpenGmailScan: () => void;
  scrollTarget?: 'zam-dedektoru' | null;
  onScrollTargetHandled?: () => void;
}) {
  const zamDedektoruRef = useRef<HTMLDivElement | null>(null);
  const [highlightHikes, setHighlightHikes] = useState(false);

  useEffect(() => {
    if (scrollTarget !== 'zam-dedektoru' || !summary) return;
    const raf = window.requestAnimationFrame(() => {
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      zamDedektoruRef.current?.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'center',
      });
      setHighlightHikes(true);
      onScrollTargetHandled?.();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [scrollTarget, summary, onScrollTargetHandled]);

  useEffect(() => {
    if (!highlightHikes) return;
    const timer = window.setTimeout(() => setHighlightHikes(false), 1500);
    return () => window.clearTimeout(timer);
  }, [highlightHikes]);

  if (!summary) {
    return (
      <div className="py-12 text-center text-sm text-[#64625D]">Analiz verileri yükleniyor...</div>
    );
  }

  const categorySlices = summary.by_category.map((c, idx) => ({
    label: c.category,
    value: c.monthly_total_try,
    percentage: c.percentage,
    color: EDITORIAL_CHART_PALETTE[idx % EDITORIAL_CHART_PALETTE.length],
  }));

  const cycleSlices = summary.by_billing_cycle.map((c) => ({
    label: c.label,
    value: c.monthly_total_try,
    percentage: c.percentage,
    color: CYCLE_COLORS[c.billing_cycle] ?? '#5B6B73',
  }));

  const topMax = Math.max(...summary.top_subscriptions.map((s) => s.monthly_equivalent_try), 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#141413]">
            Harcama Analizi
          </h1>
          <p className="mt-0.5 text-xs text-[#64625D]">
            Abonelik giderlerinizin kategori, döngü ve para birimi kırılımı.
          </p>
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

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E7E3DA] bg-white p-3.5 shadow-card sm:p-5">
          <p className="text-xs font-semibold text-[#64625D]">Aylık Toplam</p>
          <p className="tabular-nums mt-1.5 text-lg font-extrabold tracking-tight text-[#141413] sm:text-2xl">
            {formatTry(summary.monthly_total_try)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E7E3DA] bg-white p-3.5 shadow-card sm:p-5">
          <p className="text-xs font-semibold text-[#64625D]">Yıllık Toplam</p>
          <p className="tabular-nums mt-1.5 text-lg font-extrabold tracking-tight text-[#0B5D47] sm:text-2xl">
            {formatTry(summary.annual_total_try)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E7E3DA] bg-white p-3.5 shadow-card sm:p-5">
          <p className="text-xs font-semibold text-[#64625D]">Aktif Abonelikler</p>
          <p className="tabular-nums mt-1.5 text-lg font-extrabold tracking-tight text-[#141413] sm:text-2xl">
            {summary.active_count}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E7E3DA] bg-white p-3.5 shadow-card sm:p-5">
          <p className="text-xs font-semibold text-[#64625D]">Deneme Sonrası Risk</p>
          <p className="tabular-nums mt-1.5 text-lg font-extrabold tracking-tight text-[#9A711D] sm:text-2xl">
            {formatTry(summary.post_trial_monthly_exposure_try)}
          </p>
        </div>
      </div>

      {/* Category Donut + 6-month trend */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#E7E3DA] bg-white p-5 shadow-card lg:col-span-6">
          <h2 className="mb-4 text-base font-bold tracking-tight text-[#141413]">
            Kategoriye Göre Harcama
          </h2>
          <DonutChart
            slices={categorySlices}
            centerValue={formatTry(summary.monthly_total_try)}
            centerLabel="Aylık"
          />
        </div>

        <div className="rounded-2xl border border-[#E7E3DA] bg-white p-5 shadow-card lg:col-span-6">
          <h2 className="mb-1 text-base font-bold tracking-tight text-[#141413]">
            Aylık Harcama Trendi (6 Ay)
          </h2>
          <p className="text-xs text-[#64625D]">
            Mevcut aktif abonelikler baz alınarak hesaplanan aylık görünüm
          </p>
          <TrendBarChart points={summary.monthly_trend} />
        </div>
      </div>

      {/* Top Subscriptions + Billing Cycle + Currency Exposure */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#E7E3DA] bg-white p-5 shadow-card lg:col-span-6">
          <h2 className="mb-4 text-base font-bold tracking-tight text-[#141413]">
            En Yüksek Abonelikler
          </h2>
          <div className="space-y-3.5">
            {summary.top_subscriptions.length === 0 ? (
              <p className="text-sm text-[#64625D]">Aktif abonelik bulunmuyor.</p>
            ) : (
              summary.top_subscriptions.map((sub) => {
                const widthPct = Math.max(
                  10,
                  Math.round((sub.monthly_equivalent_try / topMax) * 100)
                );
                return (
                  <div
                    key={sub.id}
                    className="flex flex-col gap-1.5 sm:grid sm:grid-cols-12 sm:items-center sm:gap-3"
                  >
                    <div className="flex items-center justify-between gap-2 sm:col-span-5 sm:justify-start">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <ServiceLogo
                          name={sub.service_name}
                          logoSlug={sub.logo_slug}
                          domain={sub.domain}
                          iconKey={sub.icon_key}
                          brandColor={sub.brand_color}
                          size="sm"
                        />
                        <span className="truncate text-xs font-bold text-[#141413]">
                          {sub.service_name}
                        </span>
                        {(sub.shared_count ?? 1) > 1 && (
                          <span className="tabular-nums shrink-0 rounded-full bg-[#F4F1EA] px-1.5 py-0.5 text-[10px] font-semibold text-[#64625D]">
                            1/{sub.shared_count}
                          </span>
                        )}
                      </div>
                      <span className="tabular-nums shrink-0 text-xs font-extrabold text-[#141413] sm:hidden">
                        {formatTry(sub.monthly_equivalent_try)}
                      </span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-[#F0ECE4] sm:col-span-4">
                      <div
                        className="h-full rounded-full bg-[#0B5D47]"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                    <span className="tabular-nums hidden text-right text-xs font-extrabold text-[#141413] sm:col-span-3 sm:block">
                      {formatTry(sub.monthly_equivalent_try)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="space-y-6 lg:col-span-6">
          <div className="rounded-2xl border border-[#E7E3DA] bg-white p-5 shadow-card">
            <h2 className="mb-4 text-base font-bold tracking-tight text-[#141413]">
              Ödeme Döngüsüne Göre Harcama
            </h2>
            <DonutChart
              slices={cycleSlices}
              centerValue={String(summary.active_count + summary.trial_count)}
              centerLabel="Kayıt"
            />
          </div>

          <div className="rounded-2xl border border-[#E7E3DA] bg-white p-5 shadow-card">
            <h2 className="mb-3 text-base font-bold tracking-tight text-[#141413]">
              Para Birimi Dağılımı (Aylık Eşdeğer)
            </h2>
            <div className="grid gap-3 sm:grid-cols-3">
              {summary.by_currency.map((item) => (
                <div
                  key={item.currency}
                  className="rounded-xl border border-[#E7E3DA] bg-[#FAF8F4] p-3"
                >
                  <p className="text-xs font-bold text-[#64625D]">{item.currency}</p>
                  <p className="tabular-nums mt-1 text-sm font-extrabold text-[#141413]">
                    {formatCurrency(item.original_monthly_total, item.currency)}
                  </p>
                  <p className="tabular-nums text-[11px] text-[#96928A]">
                    ≈ {formatTry(item.monthly_total_try)} ({item.count} adet)
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Zam Dedektörü Section */}
      <div
        id="zam-dedektoru"
        ref={zamDedektoruRef}
        className={`rounded-2xl border bg-white p-5 transition-all duration-500 ${
          highlightHikes
            ? 'border-[#D94832]/50 ring-2 ring-[#D94832]/35 shadow-[0_8px_28px_-6px_rgba(217,72,50,0.16)]'
            : 'border-[#E7E3DA] shadow-card'
        }`}
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#F6CFC8] bg-[#FDF0ED] text-[#D94832]">
              <TrendingUp className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight text-[#141413]">
                Zam Dedektörü
              </h2>
              <p className="text-xs text-[#64625D]">
                Önceki döneme göre fiyatı artan aktif abonelikler
              </p>
            </div>
          </div>
          {(summary.price_hikes?.length ?? 0) > 0 && (
            <span className="tabular-nums rounded-full border border-[#F6CFC8] bg-[#FDF0ED] px-3 py-1 text-center text-xs font-extrabold text-[#D94832]">
              Toplam Yıllık Ek Yük: +{formatTry(summary.total_annual_hike_impact_try ?? 0)}
            </span>
          )}
        </div>

        {!summary.price_hikes || summary.price_hikes.length === 0 ? (
          <div className="flex items-center gap-3 rounded-xl border border-[#CBE0D8] bg-[#EAF3F0]/60 px-4 py-4 text-xs font-medium text-[#0B5D47]">
            <ShieldCheck className="h-5 w-5 shrink-0 text-[#0B5D47]" />
            <span>Son ödemelerinizde gizli zam tespit edilmedi.</span>
          </div>
        ) : (
          <div className="divide-y divide-[#F0ECE4]">
            {summary.price_hikes.map((item) => (
              <div
                key={item.subscription_id}
                className="flex flex-col items-start gap-2 py-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <ServiceLogo
                    name={item.service_name}
                    logoSlug={item.logo_slug}
                    domain={item.domain}
                    iconKey={item.icon_key}
                    brandColor={item.brand_color}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-bold text-[#141413]">
                        {item.service_name}
                      </span>
                      <span className="tabular-nums rounded-full border border-[#F6CFC8] bg-[#FDF0ED] px-2 py-0.5 text-[10px] font-extrabold text-[#D94832]">
                        ↑ %{item.increase_percent}
                      </span>
                    </div>
                    <p className="text-xs text-[#64625D]">
                      {item.category} • {getCycleLabel(item.billing_cycle)}
                      {item.detected_at ? ` • ${formatDateTR(item.detected_at)}` : ''}
                    </p>
                  </div>
                </div>

                <div className="pl-11 text-left sm:pl-0 sm:text-right">
                  <p className="tabular-nums text-xs font-semibold text-[#96928A]">
                    <span className="line-through">
                      {formatCurrency(item.previous_amount, item.currency)}
                    </span>{' '}
                    →{' '}
                    <span className="font-extrabold text-[#141413]">
                      {formatCurrency(item.current_amount, item.currency)}
                    </span>
                  </p>
                  <p className="tabular-nums text-[11px] font-bold text-[#D94832]">
                    +{formatTry(item.annual_impact_try)} / yıl
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
