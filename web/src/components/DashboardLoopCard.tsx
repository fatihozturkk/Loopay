import { useMemo, useState } from 'react';
import { ChevronDown, TrendingUp } from 'lucide-react';
import {
  formatCurrency,
  formatDaysRemaining,
  formatTry,
  type Subscription,
} from '@loopay/shared';
import { ServiceLogo } from './ServiceLogo';

const SVG_SIZE = 320;
const SVG_CENTER = SVG_SIZE / 2;
const RING_RADIUS = 122;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const MIN_NODE_GAP_RAD = 28 * (Math.PI / 180);

function parseBillingDay(isoDate: string): number {
  const day = Number.parseInt(isoDate.slice(8, 10), 10);
  if (Number.isNaN(day) || day < 1) return 1;
  return Math.min(30, day);
}

interface PositionedNode {
  sub: Subscription;
  billingDay: number;
  left: string;
  top: string;
}

export function DashboardLoopCard({
  subscriptions,
  monthlyTotalTry,
  onSelectSubscription,
}: {
  subscriptions: Subscription[];
  monthlyTotalTry: number;
  onSelectSubscription: (sub: Subscription) => void;
}) {
  const [focusedSubId, setFocusedSubId] = useState<string | null>(null);
  const [listExpanded, setListExpanded] = useState(false);

  const activeSubs = useMemo(
    () =>
      subscriptions
        .filter((s) => s.status === 'active' || s.status === 'trial')
        .sort((a, b) => a.days_until_renewal - b.days_until_renewal),
    [subscriptions]
  );

  const ringSubs = useMemo(() => activeSubs.slice(0, 10), [activeSubs]);
  const currentDay = Math.min(30, Math.max(1, new Date().getDate()));
  const arcLength = (currentDay / 30) * RING_CIRCUMFERENCE;
  const tipAngle = (currentDay / 30) * 2 * Math.PI - Math.PI / 2;
  const tipX = SVG_CENTER + RING_RADIUS * Math.cos(tipAngle);
  const tipY = SVG_CENTER + RING_RADIUS * Math.sin(tipAngle);

  const positionedNodes = useMemo<PositionedNode[]>(() => {
    if (ringSubs.length === 0) return [];

    const sorted = ringSubs
      .map((sub) => {
        const billingDay = parseBillingDay(sub.next_renewal_date);
        const rawAngle = (billingDay / 30) * 2 * Math.PI;
        return { sub, billingDay, rawAngle };
      })
      .sort((a, b) => {
        if (a.rawAngle !== b.rawAngle) return a.rawAngle - b.rawAngle;
        if (a.sub.days_until_renewal !== b.sub.days_until_renewal) {
          return a.sub.days_until_renewal - b.sub.days_until_renewal;
        }
        return a.sub.service_name.localeCompare(b.sub.service_name);
      });

    const n = sorted.length;
    const angles = sorted.map((item) => item.rawAngle);
    const minGap = Math.min(MIN_NODE_GAP_RAD, (2 * Math.PI * 0.92) / Math.max(1, n));

    if (n > 1) {
      for (let iter = 0; iter < 40; iter++) {
        for (let i = 0; i < n - 1; i++) {
          const gap = angles[i + 1] - angles[i];
          if (gap < minGap) {
            const push = (minGap - gap) / 2;
            angles[i] -= push;
            angles[i + 1] += push;
          }
        }
        const wrapGap = angles[0] + 2 * Math.PI - angles[n - 1];
        if (wrapGap < minGap) {
          const push = (minGap - wrapGap) / 2;
          angles[n - 1] -= push;
          angles[0] += push;
        }
      }
    }

    return sorted.map((item, idx) => {
      const screenAngle = angles[idx] - Math.PI / 2;
      const x = SVG_CENTER + RING_RADIUS * Math.cos(screenAngle);
      const y = SVG_CENTER + RING_RADIUS * Math.sin(screenAngle);

      return {
        sub: item.sub,
        billingDay: item.billingDay,
        left: `${(x / SVG_SIZE) * 100}%`,
        top: `${(y / SVG_SIZE) * 100}%`,
      };
    });
  }, [ringSubs]);

  const focusedNode = useMemo(
    () => positionedNodes.find((n) => n.sub.id === focusedSubId) ?? null,
    [positionedNodes, focusedSubId]
  );

  const { paidTry, remainingTry } = useMemo(() => {
    let paid = 0;
    let remaining = 0;
    for (const sub of subscriptions) {
      if (sub.status !== 'active') continue;
      const billingDay = parseBillingDay(sub.next_renewal_date);
      if (billingDay <= currentDay) {
        paid += sub.monthly_equivalent_try;
      } else {
        remaining += sub.monthly_equivalent_try;
      }
    }
    return {
      paidTry: Math.round(paid * 100) / 100,
      remainingTry: Math.round(remaining * 100) / 100,
    };
  }, [subscriptions, currentDay]);

  const cycleItems = useMemo(
    () =>
      activeSubs
        .map((sub) => {
          const billingDay = parseBillingDay(sub.next_renewal_date);
          const sc = Math.max(1, sub.shared_count ?? 1);
          return {
            sub,
            billingDay,
            isPaidThisCycle: billingDay <= currentDay,
            shareAmount: sub.amount / sc,
          };
        })
        .sort((a, b) => {
          if (a.billingDay !== b.billingDay) return a.billingDay - b.billingDay;
          if (a.sub.days_until_renewal !== b.sub.days_until_renewal) {
            return a.sub.days_until_renewal - b.sub.days_until_renewal;
          }
          return a.sub.service_name.localeCompare(b.sub.service_name);
        }),
    [activeSubs, currentDay]
  );

  const nextUpcomingItem = useMemo(
    () => cycleItems.find((item) => !item.isPaidThisCycle) ?? null,
    [cycleItems]
  );

  return (
    <div
      onMouseLeave={() => setFocusedSubId(null)}
      className="rounded-2xl border border-[#E7E3DA] bg-white p-4 shadow-card sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold tracking-tight text-[#141413]">
            Aylık Ödeme Döngüsü
          </h2>
          <p className="text-xs text-[#64625D]">
            Aktif aboneliklerinizin 30 günlük yenileme dağılımı
          </p>
        </div>
        <span className="tabular-nums rounded-full border border-[#CBE0D8] bg-[#EAF3F0] px-2.5 py-1 text-[11px] font-bold text-[#0B5D47]">
          Gün {currentDay} / 30
        </span>
      </div>

      {activeSubs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#DDD8CE] bg-[#FAF8F4] py-10 text-center text-xs text-[#64625D]">
          Döngüde gösterilecek aktif abonelik bulunmuyor.
        </div>
      ) : (
        <>
          <div className="relative mx-auto my-2 h-[256px] w-[256px] sm:h-[304px] sm:w-[304px]">
            <svg viewBox="0 0 320 320" className="h-full w-full">
              {/* 30 day ticks */}
              {Array.from({ length: 30 }).map((_, idx) => {
                const angle = (idx / 30) * 2 * Math.PI - Math.PI / 2;
                const inner = idx % 5 === 0 ? 136 : 139;
                const outer = 144;
                return (
                  <line
                    key={idx}
                    x1={SVG_CENTER + inner * Math.cos(angle)}
                    y1={SVG_CENTER + inner * Math.sin(angle)}
                    x2={SVG_CENTER + outer * Math.cos(angle)}
                    y2={SVG_CENTER + outer * Math.sin(angle)}
                    stroke={idx < currentDay ? '#0B5D47' : '#DDD8CE'}
                    strokeOpacity={idx < currentDay ? 0.5 : 0.7}
                    strokeWidth={idx % 5 === 0 ? 1.6 : 1}
                    strokeLinecap="round"
                  />
                );
              })}

              {/* Base 30-day track */}
              <circle
                cx={SVG_CENTER}
                cy={SVG_CENTER}
                r={RING_RADIUS}
                fill="none"
                stroke="#ECE8DF"
                strokeWidth="9"
              />

              {/* Deep Emerald current-day arc */}
              <circle
                cx={SVG_CENTER}
                cy={SVG_CENTER}
                r={RING_RADIUS}
                fill="none"
                stroke="#0B5D47"
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={RING_CIRCUMFERENCE - arcLength}
                transform={`rotate(-90 ${SVG_CENTER} ${SVG_CENTER})`}
                style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.22, 1, 0.36, 1)' }}
              />

              {/* Current day marker dot */}
              <circle
                cx={tipX}
                cy={tipY}
                r="4.5"
                fill="#FFFFFF"
                stroke="#0B5D47"
                strokeWidth="2.5"
              />
            </svg>

            {/* Interactive Center Readout */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-12 text-center">
              {focusedNode ? (
                <div
                  key={focusedNode.sub.id}
                  className="flex flex-col items-center animate-[loopReadoutIn_240ms_ease-out]"
                >
                  <span className="max-w-[152px] truncate text-[11px] font-semibold text-[#64625D]">
                    {focusedNode.sub.service_name}
                  </span>
                  <span className="tabular-nums mt-0.5 text-xl font-extrabold tracking-tight text-[#141413]">
                    {formatCurrency(
                      focusedNode.sub.amount / Math.max(1, focusedNode.sub.shared_count ?? 1),
                      focusedNode.sub.currency
                    )}
                  </span>
                  {(focusedNode.sub.shared_count ?? 1) > 1 && (
                    <span className="tabular-nums mt-0.5 rounded-full bg-[#F4F1EA] px-2 py-0.5 text-[10px] font-semibold text-[#64625D]">
                      1/{focusedNode.sub.shared_count} pay
                    </span>
                  )}
                  <span
                    className={`tabular-nums mt-0.5 text-[11px] font-semibold ${
                      focusedNode.sub.days_until_renewal <= 0
                        ? focusedNode.sub.status === 'trial' && focusedNode.sub.days_until_renewal < 0
                          ? 'text-[#9A711D]'
                          : 'text-[#0B5D47]'
                        : focusedNode.sub.days_until_renewal <= 3
                          ? 'text-[#9A711D]'
                          : 'text-[#0B5D47]'
                    }`}
                  >
                    Ayın {focusedNode.billingDay}. günü •{' '}
                    {formatDaysRemaining(focusedNode.sub.days_until_renewal, focusedNode.sub.status)}
                  </span>
                  {focusedNode.sub.price_hike && (
                    <span className="tabular-nums mt-1.5 inline-flex items-center gap-1 rounded-full border border-[#F6CFC8] bg-[#FDF0ED] px-2 py-0.5 text-[10px] font-bold text-[#D94832]">
                      <TrendingUp className="h-2.5 w-2.5" />
                      Zam • ↑ %{focusedNode.sub.price_hike.increase_percent}
                    </span>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center animate-[loopReadoutIn_240ms_ease-out]">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#64625D]">
                    Aylık Toplam
                  </span>
                  <span className="tabular-nums mt-0.5 text-xl font-extrabold tracking-tight text-[#141413] sm:text-2xl">
                    {formatTry(monthlyTotalTry)}
                  </span>
                  <span className="tabular-nums mt-1.5 rounded-full border border-[#CBE0D8] bg-[#EAF3F0] px-2.5 py-0.5 text-[10px] font-bold text-[#0B5D47]">
                    {activeSubs.length} aktif ödeme
                  </span>
                </div>
              )}
            </div>

            {/* Active Subscription Nodes */}
            {positionedNodes.map(({ sub, billingDay, left, top }) => {
              const isSelected = focusedSubId === sub.id;
              const sc = Math.max(1, sub.shared_count ?? 1);
              const shareFormatted = formatCurrency(sub.amount / sc, sub.currency);
              return (
                <button
                  key={sub.id}
                  type="button"
                  onMouseEnter={() => setFocusedSubId(sub.id)}
                  onFocus={() => setFocusedSubId(sub.id)}
                  onClick={() => {
                    if (isSelected) {
                      onSelectSubscription(sub);
                    } else {
                      setFocusedSubId(sub.id);
                    }
                  }}
                  style={{ left, top }}
                  aria-label={`${sub.service_name} • Ayın ${billingDay}. günü • ${shareFormatted}`}
                  className={`group absolute -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white p-1 ring-1 transition-all duration-200 ${
                    isSelected
                      ? 'z-20 scale-[1.14] shadow-[0_10px_24px_-6px_rgba(11,93,71,0.35)] ring-2 ring-[#0B5D47]'
                      : 'z-10 shadow-[0_6px_16px_-6px_rgba(20,20,19,0.2)] ring-[#E7E3DA] hover:scale-105 hover:ring-[#0B5D47]/70'
                  }`}
                >
                  <ServiceLogo
                    name={sub.service_name}
                    logoSlug={sub.logo_slug}
                    domain={sub.domain}
                    iconKey={sub.icon_key}
                    brandColor={sub.brand_color}
                    size="sm"
                  />
                  {sub.price_hike && (
                    <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-[#D94832] ring-2 ring-white" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Paid vs. Remaining Monthly Summary Bar */}
          <div className="mx-auto mt-1 mb-3 flex w-fit flex-wrap items-center justify-center gap-4 rounded-xl border border-[#F0ECE4] bg-[#FAF8F4] px-4 py-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#0B5D47]" />
              <span className="font-medium text-[#64625D]">Ödenen</span>
              <span className="tabular-nums font-extrabold text-[#141413]">
                {formatTry(paidTry)}
              </span>
            </div>
            <span className="h-4 w-px bg-[#E7E3DA]" aria-hidden="true" />
            <div className="flex items-center gap-2 text-xs">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#D6D1C7]" />
              <span className="font-medium text-[#64625D]">Kalan</span>
              <span className="tabular-nums font-extrabold text-[#141413]">
                {formatTry(remainingTry)}
              </span>
            </div>
          </div>

          {/* Sıradaki Ödeme Single-Row Bar */}
          <div className="mt-3 flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-[#ECE8DF] bg-[#FAF8F4] px-3 py-2">
            {nextUpcomingItem ? (
              <button
                type="button"
                onMouseEnter={() => setFocusedSubId(nextUpcomingItem.sub.id)}
                onFocus={() => setFocusedSubId(nextUpcomingItem.sub.id)}
                onClick={() => setFocusedSubId(nextUpcomingItem.sub.id)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left transition"
              >
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#0B5D47]" />
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-xs">
                  <span className="shrink-0 font-medium text-[#64625D]">Sıradaki:</span>
                  <span className="truncate font-bold text-[#141413]">
                    {nextUpcomingItem.sub.service_name}
                  </span>
                  <span className="tabular-nums shrink-0 text-[11px] font-medium text-[#96928A]">
                    • {nextUpcomingItem.billingDay}. gün
                  </span>
                  <span className="tabular-nums shrink-0 font-extrabold text-[#0B5D47]">
                    {formatCurrency(
                      nextUpcomingItem.shareAmount,
                      nextUpcomingItem.sub.currency
                    )}
                  </span>
                </div>
              </button>
            ) : (
              <div className="flex min-w-0 flex-1 items-center gap-2 text-xs">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#0B5D47]" />
                <span className="font-semibold text-[#0B5D47]">
                  Bu ayki tüm ödemeler tamamlandı
                </span>
              </div>
            )}

            <button
              type="button"
              aria-expanded={listExpanded}
              onClick={() => setListExpanded((prev) => !prev)}
              className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border border-[#E7E3DA] bg-white px-2.5 py-1 text-[11px] font-bold text-[#141413] transition hover:border-[#CBE0D8] hover:text-[#0B5D47]"
            >
              <span>{listExpanded ? 'Gizle' : `Tümünü Gör (${cycleItems.length})`}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-200 ${
                  listExpanded ? 'rotate-180' : 'rotate-0'
                }`}
              />
            </button>
          </div>

          {/* Expandable Aligned List (Collapsed by Default) */}
          <div
            className={`grid transition-[grid-template-rows,opacity,margin] duration-200 ease-out ${
              listExpanded
                ? 'mt-2.5 grid-rows-[1fr] opacity-100'
                : 'mt-0 grid-rows-[0fr] opacity-0'
            }`}
          >
            <div className="overflow-hidden">
              <div className="grid grid-cols-1 gap-y-1.5 border-t border-[#F0ECE4] pt-2.5 md:grid-cols-2 md:gap-x-4">
                {cycleItems.map(({ sub, billingDay, isPaidThisCycle, shareAmount }) => {
                  const isSelected = focusedSubId === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onMouseEnter={() => setFocusedSubId(sub.id)}
                      onFocus={() => setFocusedSubId(sub.id)}
                      onClick={() => {
                        if (isSelected) {
                          onSelectSubscription(sub);
                        } else {
                          setFocusedSubId(sub.id);
                        }
                      }}
                      className={`flex min-h-[36px] w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left transition ${
                        isSelected
                          ? 'border-[#CBE0D8] bg-[#EAF3F0]'
                          : 'border-[#F0ECE4] bg-[#FAF8F4]/70 hover:border-[#CBE0D8] hover:bg-[#EAF3F0]/50'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            isPaidThisCycle ? 'bg-[#0B5D47]' : 'bg-[#C7C2B8]'
                          }`}
                        />
                        <span className="truncate text-xs font-semibold text-[#141413]">
                          {sub.service_name}
                        </span>
                        <span className="tabular-nums shrink-0 text-[11px] font-medium text-[#96928A]">
                          {billingDay}. gün
                        </span>
                      </div>
                      <span className="tabular-nums shrink-0 text-right text-xs font-extrabold text-[#141413]">
                        {formatCurrency(shareAmount, sub.currency)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
