import { useMemo, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Edit3, ExternalLink } from 'lucide-react';
import {
  formatCurrency,
  formatDateTR,
  formatDaysRemaining,
  formatTry,
  getCycleShortSuffix,
  type Subscription,
} from '@loopay/shared';
import { ServiceLogo } from '../components/ServiceLogo';

const WEEKDAYS_TR = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const MONTHS_FULL_TR = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

function toIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function CalendarPage({
  subscriptions,
  onSelectSubscription,
}: {
  subscriptions: Subscription[];
  onSelectSubscription: (sub: Subscription) => void;
}) {
  const today = new Date();
  const [viewMode, setViewMode] = useState<'month' | 'list'>('month');
  const [cursorYear, setCursorYear] = useState(today.getFullYear());
  const [cursorMonth, setCursorMonth] = useState(today.getMonth());
  const [selectedSub, setSelectedSub] = useState<Subscription | null>(null);

  const activeSubs = useMemo(
    () => subscriptions.filter((s) => s.status === 'active' || s.status === 'trial'),
    [subscriptions]
  );

  const byDate = useMemo(() => {
    const map = new Map<string, Subscription[]>();
    for (const sub of activeSubs) {
      const list = map.get(sub.next_renewal_date) ?? [];
      list.push(sub);
      map.set(sub.next_renewal_date, list);
    }
    return map;
  }, [activeSubs]);

  const monthSubs = useMemo(() => {
    const prefix = `${cursorYear}-${String(cursorMonth + 1).padStart(2, '0')}`;
    return activeSubs
      .filter((s) => s.next_renewal_date.startsWith(prefix))
      .sort((a, b) => a.next_renewal_date.localeCompare(b.next_renewal_date));
  }, [activeSubs, cursorYear, cursorMonth]);

  const inspectorSub =
    (selectedSub ? subscriptions.find((s) => s.id === selectedSub.id) : null) ??
    monthSubs[0] ??
    activeSubs[0] ??
    null;

  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(cursorYear, cursorMonth, 1);
    const startOffset = (firstOfMonth.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(cursorYear, cursorMonth + 1, 0).getDate();
    const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;
    const startDate = new Date(cursorYear, cursorMonth, 1 - startOffset);
    const cells: Array<{ date: Date; iso: string; inMonth: boolean }> = [];
    for (let i = 0; i < totalCells; i++) {
      const d = new Date(startDate);
      d.setDate(startDate.getDate() + i);
      cells.push({
        date: d,
        iso: toIso(d),
        inMonth: d.getMonth() === cursorMonth,
      });
    }
    return cells;
  }, [cursorYear, cursorMonth]);

  const shiftMonth = (delta: number) => {
    const next = new Date(cursorYear, cursorMonth + delta, 1);
    setCursorYear(next.getFullYear());
    setCursorMonth(next.getMonth());
  };

  const resetToday = () => {
    setCursorYear(today.getFullYear());
    setCursorMonth(today.getMonth());
  };

  const todayIso = toIso(today);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#141413]">
            Yenileme Takvimi
          </h1>
          <p className="mt-0.5 text-xs text-[#64625D]">
            Yaklaşan tüm abonelik yenileme ve deneme bitiş tarihlerini görün.
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-start">
          <button
            type="button"
            onClick={resetToday}
            className="min-h-[40px] rounded-xl border border-[#DDD8CE] bg-white px-3 py-1.5 text-xs font-bold text-[#141413] transition hover:bg-[#FAF8F4] sm:min-h-0"
          >
            Bugün
          </button>
          <div className="inline-flex min-h-[40px] items-center rounded-xl border border-[#E7E3DA] bg-white px-1 py-1 shadow-[0_1px_2px_rgba(20,20,19,0.03)] sm:min-h-0">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="rounded-lg p-1.5 text-[#64625D] transition hover:bg-[#FAF8F4] hover:text-[#141413] sm:p-1"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[104px] text-center text-xs font-bold text-[#141413] sm:min-w-[120px]">
              {MONTHS_FULL_TR[cursorMonth]} {cursorYear}
            </span>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="rounded-lg p-1.5 text-[#64625D] transition hover:bg-[#FAF8F4] hover:text-[#141413] sm:p-1"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="inline-flex min-h-[40px] rounded-xl border border-[#E2DDD3] bg-[#EBE7DF] p-1 sm:min-h-0">
            <button
              type="button"
              onClick={() => setViewMode('month')}
              className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                viewMode === 'month'
                  ? 'bg-white text-[#141413] shadow-[0_1px_2px_rgba(20,20,19,0.08)]'
                  : 'text-[#64625D] hover:text-[#141413]'
              }`}
            >
              Ay
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                viewMode === 'list'
                  ? 'bg-white text-[#141413] shadow-[0_1px_2px_rgba(20,20,19,0.08)]'
                  : 'text-[#64625D] hover:text-[#141413]'
              }`}
            >
              Liste
            </button>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#E7E3DA] bg-white p-3 shadow-card sm:p-4 lg:col-span-8">
          {viewMode === 'month' ? (
            <>
              <div className="mb-2 grid grid-cols-7 text-center text-[11px] font-semibold uppercase tracking-wider text-[#96928A]">
                {WEEKDAYS_TR.map((day) => (
                  <div key={day} className="py-1.5 sm:py-2">
                    {day}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
                {calendarCells.map((cell) => {
                  const items = byDate.get(cell.iso) ?? [];
                  const isToday = cell.iso === todayIso;
                  const hasSelected = items.some((s) => inspectorSub?.id === s.id);
                  return (
                    <div
                      key={cell.iso}
                      onClick={() => {
                        if (items.length > 0) setSelectedSub(items[0]);
                      }}
                      className={`min-h-[54px] rounded-xl border p-1 transition sm:min-h-[88px] sm:p-1.5 ${
                        items.length > 0 ? 'cursor-pointer sm:cursor-default' : ''
                      } ${
                        hasSelected
                          ? isToday
                            ? 'border-[#0B5D47] bg-[#EAF3F0]/80 sm:border-[#0B5D47]/70 sm:bg-[#EAF3F0]/45'
                            : 'border-[#0B5D47] bg-[#EAF3F0]/70 sm:border-[#F0ECE4] sm:bg-white'
                          : isToday
                            ? 'border-[#0B5D47]/60 bg-[#EAF3F0]/45'
                            : cell.inMonth
                              ? 'border-[#F0ECE4] bg-white'
                              : 'border-transparent bg-[#FAF8F4]/70 opacity-50'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-center px-0.5 sm:justify-between sm:px-1">
                        <span
                          className={`tabular-nums inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
                            isToday
                              ? 'bg-[#0B5D47] font-extrabold text-white shadow-sm'
                              : 'text-[#64625D]'
                          }`}
                        >
                          {cell.date.getDate()}
                        </span>
                      </div>

                      {/* Mobile dot indicators */}
                      {items.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1 px-0.5 sm:hidden">
                          {items.slice(0, 3).map((sub) => (
                            <span
                              key={sub.id}
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: sub.brand_color ?? '#0B5D47' }}
                            />
                          ))}
                          {items.length > 3 && (
                            <span className="text-[9px] font-bold text-[#64625D]">
                              +{items.length - 3}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Desktop service pills */}
                      <div className="hidden space-y-1 sm:block">
                        {items.map((sub) => (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => setSelectedSub(sub)}
                            className={`flex w-full items-center gap-1.5 rounded-lg px-1.5 py-1 text-left text-[10px] font-bold transition ${
                              inspectorSub?.id === sub.id
                                ? 'bg-[#0B5D47] text-white'
                                : 'bg-[#F4F1EA] text-[#141413] hover:bg-[#EAF3F0] hover:text-[#0B5D47]'
                            }`}
                          >
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: sub.brand_color ?? '#0B5D47' }}
                            />
                            <span className="truncate">{sub.service_name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="divide-y divide-[#F0ECE4]">
              {monthSubs.length === 0 ? (
                <p className="py-12 text-center text-sm text-[#64625D]">
                  Bu ay için planlı yenileme bulunmuyor.
                </p>
              ) : (
                monthSubs.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setSelectedSub(sub)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-2 py-3.5 text-left transition hover:bg-[#FAF8F4]"
                  >
                    <div className="flex items-center gap-3">
                      <ServiceLogo
                        name={sub.service_name}
                        logoSlug={sub.logo_slug}
                        domain={sub.domain}
                        iconKey={sub.icon_key}
                        brandColor={sub.brand_color}
                      />
                      <div>
                        <p className="text-sm font-bold text-[#141413]">
                          {sub.service_name}
                        </p>
                        <p className="tabular-nums text-xs text-[#64625D]">
                          {formatDateTR(sub.next_renewal_date)} •{' '}
                          {formatDaysRemaining(sub.days_until_renewal, sub.status)}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="tabular-nums text-sm font-extrabold text-[#141413]">
                        {formatCurrency(
                          sub.amount / Math.max(1, sub.shared_count ?? 1),
                          sub.currency
                        )}
                      </span>
                      {(sub.shared_count ?? 1) > 1 && (
                        <p className="tabular-nums text-[10px] font-medium text-[#64625D]">
                          1/{sub.shared_count} pay
                        </p>
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Right Side Inspector */}
        <div className="space-y-5 lg:col-span-4">
          <div className="rounded-2xl border border-[#E7E3DA] bg-white p-5 shadow-card">
            <h2 className="mb-4 text-sm font-bold text-[#141413]">
              Seçili Yenileme
            </h2>
            {inspectorSub ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <ServiceLogo
                    name={inspectorSub.service_name}
                    logoSlug={inspectorSub.logo_slug}
                    domain={inspectorSub.domain}
                    iconKey={inspectorSub.icon_key}
                    brandColor={inspectorSub.brand_color}
                    size="lg"
                  />
                  <div>
                    <p className="text-base font-extrabold text-[#141413]">
                      {inspectorSub.service_name}
                    </p>
                    <p className="text-xs text-[#64625D]">
                      {inspectorSub.category} • {inspectorSub.payment_label}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border border-[#F0ECE4] bg-[#FAF8F4] p-3.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#64625D]">Yenileme Tarihi</span>
                    <span className="tabular-nums font-bold text-[#141413]">
                      {formatDateTR(inspectorSub.next_renewal_date, true)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#64625D]">Tutar</span>
                    <span className="tabular-nums font-bold text-[#141413]">
                      {formatCurrency(
                        inspectorSub.amount / Math.max(1, inspectorSub.shared_count ?? 1),
                        inspectorSub.currency
                      )}{' '}
                      {getCycleShortSuffix(inspectorSub.billing_cycle)}
                    </span>
                  </div>
                  {(inspectorSub.shared_count ?? 1) > 1 && (
                    <div className="flex justify-between">
                      <span className="text-[#64625D]">Ortak Plan</span>
                      <span className="tabular-nums font-semibold text-[#64625D]">
                        Toplam {formatCurrency(inspectorSub.amount, inspectorSub.currency)} •{' '}
                        {inspectorSub.shared_count} kişi
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-[#64625D]">Kalan Süre</span>
                    <span
                      className={`tabular-nums font-bold ${
                        inspectorSub.status === 'trial' && inspectorSub.days_until_renewal < 0
                          ? 'text-[#9A711D]'
                          : 'text-[#0B5D47]'
                      }`}
                    >
                      {formatDaysRemaining(inspectorSub.days_until_renewal, inspectorSub.status)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectSubscription(inspectorSub)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0B5D47] py-2.5 text-xs font-bold text-white transition hover:bg-[#084736]"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Aboneliği Düzenle
                  </button>
                  {inspectorSub.cancel_url && (
                    <a
                      href={inspectorSub.cancel_url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#DDD8CE] bg-white py-2 text-xs font-bold text-[#141413] transition hover:bg-[#FAF8F4]"
                    >
                      İptal / Yönetim Sayfasına Git <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-[#64625D]">
                <CalendarIcon className="mx-auto mb-2 h-6 w-6 text-[#96928A]" />
                Detay görmek için takvimden bir yenileme seçin.
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#E7E3DA] bg-white p-5 shadow-card">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#141413]">Bu Ay</h2>
              <span className="tabular-nums rounded-full border border-[#CBE0D8] bg-[#EAF3F0] px-2.5 py-0.5 text-[11px] font-bold text-[#0B5D47]">
                {monthSubs.length} yenileme
              </span>
            </div>
            <div className="space-y-2.5">
              {monthSubs.length === 0 ? (
                <p className="text-xs text-[#64625D]">Bu ay yenileme yok.</p>
              ) : (
                monthSubs.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setSelectedSub(sub)}
                    className="flex w-full items-center justify-between rounded-xl p-1.5 text-left transition hover:bg-[#FAF8F4]"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ServiceLogo
                        name={sub.service_name}
                        logoSlug={sub.logo_slug}
                        domain={sub.domain}
                        iconKey={sub.icon_key}
                        brandColor={sub.brand_color}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#141413]">
                          {sub.service_name}
                        </p>
                        <p className="tabular-nums text-[11px] text-[#96928A]">
                          {formatDateTR(sub.next_renewal_date)}
                        </p>
                      </div>
                    </div>
                    <span className="tabular-nums text-xs font-bold text-[#141413]">
                      {formatTry(sub.amount_try)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
