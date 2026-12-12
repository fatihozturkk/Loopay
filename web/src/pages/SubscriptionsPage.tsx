import { useMemo, useState } from 'react';
import { Edit3, ExternalLink, Mail, Pause, Play, Plus, Search, Trash2 } from 'lucide-react';
import {
  CATEGORIES,
  formatCurrency,
  formatDateTR,
  formatDaysRemaining,
  formatTry,
  getCycleLabel,
  getStatusLabel,
  type Currency,
  type Subscription,
  type SubscriptionStatus,
} from '@loopay/shared';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ServiceLogo } from '../components/ServiceLogo';
import { PriceHikeBanner } from '../components/PriceHikeBanner';

const STATUS_STYLE: Record<SubscriptionStatus, string> = {
  active: 'bg-[#EAF3F0] text-[#0B5D47] ring-1 ring-[#CBE0D8]',
  trial: 'bg-[#FAF3E3] text-[#9A711D] ring-1 ring-[#EFE0BC]',
  paused: 'bg-[#F4F1EA] text-[#64625D] ring-1 ring-[#E7E3DA]',
  cancelled: 'bg-[#F4F1EA] text-[#96928A] ring-1 ring-[#E7E3DA]',
};

export function SubscriptionsPage({
  subscriptions,
  globalSearch,
  priceHikeCount = 0,
  totalAnnualHikeImpactTry = 0,
  onNavigateInsights,
  onSelectSubscription,
  onRefresh,
  onOpenAddModal,
  onOpenGmailScan,
}: {
  subscriptions: Subscription[];
  globalSearch: string;
  priceHikeCount?: number;
  totalAnnualHikeImpactTry?: number;
  onNavigateInsights?: () => void;
  onSelectSubscription: (sub: Subscription) => void;
  onRefresh: () => Promise<void>;
  onOpenAddModal: () => void;
  onOpenGmailScan: () => void;
}) {
  const { api } = useAuth();
  const { showToast } = useToast();

  const [localSearch, setLocalSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<SubscriptionStatus | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [currencyFilter, setCurrencyFilter] = useState<Currency | 'all'>('all');

  const query = (localSearch || globalSearch).trim().toLowerCase();

  const filtered = useMemo(() => {
    return subscriptions.filter((sub) => {
      if (statusFilter !== 'all' && sub.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && sub.category !== categoryFilter) return false;
      if (currencyFilter !== 'all' && sub.currency !== currencyFilter) return false;
      if (query) {
        const hay = `${sub.service_name} ${sub.category} ${sub.payment_label}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [subscriptions, statusFilter, categoryFilter, currencyFilter, query]);

  const togglePause = async (sub: Subscription) => {
    try {
      const nextStatus: SubscriptionStatus = sub.status === 'paused' ? 'active' : 'paused';
      await api.updateSubscription(sub.id, { status: nextStatus });
      showToast(
        nextStatus === 'paused'
          ? `${sub.service_name} duraklatıldı.`
          : `${sub.service_name} yeniden aktifleştirildi.`
      );
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'İşlem başarısız.', 'error');
    }
  };

  const handleDelete = async (sub: Subscription) => {
    try {
      await api.deleteSubscription(sub.id);
      showToast(`${sub.service_name} silindi.`);
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Silinemedi.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#141413]">
            Tüm Abonelikler
          </h1>
          <p className="mt-0.5 text-xs text-[#64625D]">
            <span className="tabular-nums font-semibold text-[#141413]">{filtered.length}</span>{' '}
            kayıt listeleniyor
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

      {/* Filters */}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-[#E7E3DA] bg-white p-3.5 shadow-card sm:flex-row sm:flex-wrap sm:items-center sm:gap-3 sm:p-4">
        <div className="relative w-full sm:min-w-[200px] sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#96928A]" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder="Servis adı veya kart etiketi ara..."
            className="min-h-[40px] w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] py-2 pl-9 pr-3 text-xs text-[#141413] placeholder:text-[#96928A] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15 sm:min-h-0"
          />
        </div>

        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center sm:gap-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as SubscriptionStatus | 'all')}
            className="min-h-[40px] w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-xs font-semibold text-[#141413] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15 sm:min-h-0 sm:w-auto"
          >
            <option value="all">Tüm Durumlar</option>
            <option value="active">Aktif</option>
            <option value="trial">Deneme</option>
            <option value="paused">Duraklatıldı</option>
            <option value="cancelled">İptal Edildi</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="min-h-[40px] w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-xs font-semibold text-[#141413] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15 sm:min-h-0 sm:w-auto"
          >
            <option value="all">Tüm Kategoriler</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={currencyFilter}
            onChange={(e) => setCurrencyFilter(e.target.value as Currency | 'all')}
            className="col-span-2 min-h-[40px] w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-xs font-semibold text-[#141413] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15 sm:col-span-1 sm:min-h-0 sm:w-auto"
          >
            <option value="all">Tüm Para Birimleri</option>
            <option value="TRY">TRY (₺)</option>
            <option value="USD">USD ($)</option>
            <option value="EUR">EUR (€)</option>
          </select>
        </div>
      </div>

      {/* Zam Dedektörü Banner */}
      <PriceHikeBanner
        count={priceHikeCount}
        totalAnnualImpactTry={totalAnnualHikeImpactTry}
        onViewDetails={onNavigateInsights}
      />

      {/* Table (Desktop >= md) + Cards (Mobile < md) */}
      <div className="overflow-hidden rounded-2xl border border-[#E7E3DA] bg-white shadow-card">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-sm text-[#64625D]">
            Filtreye uyan abonelik bulunamadı.
          </div>
        ) : (
          <>
            <div className="divide-y divide-[#F0ECE4] md:hidden">
              {filtered.map((sub) => {
                const sc = Math.max(1, sub.shared_count ?? 1);
                const shareAmount = sub.amount / sc;
                return (
                  <div
                    key={sub.id}
                    onClick={() => onSelectSubscription(sub)}
                    className="cursor-pointer p-4 transition active:bg-[#FAF8F4]"
                  >
                    {/* Top row: Icon + Name + Category/Shared on left, Price on right */}
                    <div className="flex items-start justify-between gap-3">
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
                            {sc > 1 && (
                              <span className="tabular-nums shrink-0 rounded-full bg-[#F4F1EA] px-2 py-0.5 text-[10px] font-bold text-[#64625D]">
                                1/{sc} pay
                              </span>
                            )}
                          </div>
                          <p className="truncate text-xs text-[#64625D]">
                            {sub.category} • {getCycleLabel(sub.billing_cycle)}
                          </p>
                          {sub.source_email && (
                            <span
                              title={`Kaynak mail: ${sub.source_email}`}
                              className="mt-1 inline-flex max-w-[190px] items-center gap-1 truncate rounded-full border border-[#E7E3DA] bg-[#FAF8F4] px-2 py-0.5 text-[10px] font-medium text-[#64625D]"
                            >
                              <Mail className="h-2.5 w-2.5 shrink-0 text-[#0B5D47]" />
                              <span className="truncate">{sub.source_email}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <p className="tabular-nums text-sm font-extrabold text-[#141413]">
                            {formatCurrency(shareAmount, sub.currency)}
                          </p>
                          {sub.price_hike && (
                            <span className="tabular-nums inline-flex items-center rounded-full bg-[#FDF0ED] px-1.5 py-0.5 text-[10px] font-extrabold text-[#D94832] ring-1 ring-[#F6CFC8]">
                              ↑ %{sub.price_hike.increase_percent}
                            </span>
                          )}
                        </div>
                        {sc > 1 && (
                          <p className="tabular-nums text-[10px] font-medium text-[#64625D]">
                            Toplam {formatCurrency(sub.amount, sub.currency)} • {sc} kişi
                          </p>
                        )}
                        {sub.currency !== 'TRY' && (
                          <p className="tabular-nums text-[10px] text-[#96928A]">
                            ≈ {formatTry(sub.amount_try)}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Bottom row: Renewal + Status badge + Quick Actions */}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F4F1EA] pt-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            STATUS_STYLE[sub.status]
                          }`}
                        >
                          {getStatusLabel(sub.status)}
                        </span>
                        <span className="tabular-nums text-xs font-semibold text-[#141413]">
                          {formatDateTR(sub.next_renewal_date)}
                        </span>
                        <span
                          className={`tabular-nums text-[11px] ${
                            sub.status === 'trial' && sub.days_until_renewal < 0
                              ? 'font-semibold text-[#9A711D]'
                              : sub.days_until_renewal === 0
                                ? 'font-semibold text-[#0B5D47]'
                                : 'text-[#96928A]'
                          }`}
                        >
                          ({formatDaysRemaining(sub.days_until_renewal, sub.status)})
                        </span>
                      </div>

                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectSubscription(sub)}
                          title="Düzenle"
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#E7E3DA] bg-white px-2.5 py-1 text-[11px] font-bold text-[#64625D] transition hover:border-[#0B5D47] hover:text-[#0B5D47]"
                        >
                          <Edit3 className="h-3 w-3" />
                          Düzenle
                        </button>
                        {sub.cancel_url && (
                          <a
                            href={sub.cancel_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#E7E3DA] bg-white px-2.5 py-1 text-[11px] font-bold text-[#141413] transition hover:border-[#0B5D47] hover:text-[#0B5D47]"
                          >
                            Yönet <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        {(sub.status === 'active' || sub.status === 'paused') && (
                          <button
                            type="button"
                            onClick={() => togglePause(sub)}
                            title={sub.status === 'paused' ? 'Aktifleştir' : 'Duraklat'}
                            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg p-1.5 text-[#96928A] transition hover:bg-[#F4F1EA] hover:text-[#141413]"
                          >
                            {sub.status === 'paused' ? (
                              <Play className="h-4 w-4 text-[#0B5D47]" />
                            ) : (
                              <Pause className="h-4 w-4" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(sub)}
                          title="Sil"
                          className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg p-1.5 text-[#96928A] transition hover:bg-[#FDF0ED] hover:text-[#D94832]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
              <thead className="border-b border-[#F0ECE4] bg-[#FAF8F4] text-[11px] font-semibold uppercase tracking-wider text-[#64625D]">
                <tr>
                  <th className="px-5 py-3.5">Servis</th>
                  <th className="px-4 py-3.5">Ödeme Kanalı</th>
                  <th className="px-4 py-3.5">Yenileme</th>
                  <th className="px-4 py-3.5">Tutar</th>
                  <th className="px-4 py-3.5">Durum</th>
                  <th className="px-5 py-3.5 text-right">İşlemler</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0ECE4]">
                {filtered.map((sub) => (
                  <tr
                    key={sub.id}
                    onClick={() => onSelectSubscription(sub)}
                    className="cursor-pointer transition-colors duration-150 hover:bg-[#FAF8F4]"
                  >
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <ServiceLogo
                          name={sub.service_name}
                          logoSlug={sub.logo_slug}
                          domain={sub.domain}
                          iconKey={sub.icon_key}
                          brandColor={sub.brand_color}
                        />
                        <div>
                          <p className="font-bold text-[#141413]">
                            {sub.service_name}
                          </p>
                          <p className="text-xs text-[#64625D]">
                            {sub.category} • {getCycleLabel(sub.billing_cycle)}
                          </p>
                          {sub.source_email && (
                            <span
                              title={`Kaynak mail: ${sub.source_email}`}
                              className="mt-1 inline-flex max-w-[210px] items-center gap-1 truncate rounded-full border border-[#E7E3DA] bg-[#FAF8F4] px-2 py-0.5 text-[10px] font-medium text-[#64625D]"
                            >
                              <Mail className="h-2.5 w-2.5 shrink-0 text-[#0B5D47]" />
                              <span className="truncate">{sub.source_email}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <span className="inline-flex items-center rounded-lg bg-[#F4F1EA] px-2.5 py-1 text-xs font-semibold text-[#64625D]">
                        {sub.payment_label}
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      <p className="tabular-nums text-xs font-semibold text-[#141413]">
                        {formatDateTR(sub.next_renewal_date)}
                      </p>
                      <p
                        className={`tabular-nums text-[11px] ${
                          sub.status === 'trial' && sub.days_until_renewal < 0
                            ? 'font-semibold text-[#9A711D]'
                            : sub.days_until_renewal === 0
                              ? 'font-semibold text-[#0B5D47]'
                              : 'text-[#96928A]'
                        }`}
                      >
                        {formatDaysRemaining(sub.days_until_renewal, sub.status)}
                      </p>
                    </td>
                    <td className="px-4 py-4">
                      {(() => {
                        const sc = Math.max(1, sub.shared_count ?? 1);
                        const shareAmount = sub.amount / sc;
                        return (
                          <>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="tabular-nums font-extrabold text-[#141413]">
                                {formatCurrency(shareAmount, sub.currency)}
                              </p>
                              {sub.price_hike && (
                                <span
                                  title={`Eski: ${formatCurrency(sub.price_hike.previous_amount, sub.currency)} → Yeni: ${formatCurrency(sub.price_hike.current_amount, sub.currency)} (+${formatCurrency(sub.price_hike.annual_impact, sub.currency)}/yıl)`}
                                  className="tabular-nums inline-flex items-center rounded-full bg-[#FDF0ED] px-2 py-0.5 text-[10px] font-extrabold text-[#D94832] ring-1 ring-[#F6CFC8]"
                                >
                                  ↑ %{sub.price_hike.increase_percent}
                                </span>
                              )}
                            </div>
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
                          </>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-4">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          STATUS_STYLE[sub.status]
                        }`}
                      >
                        {getStatusLabel(sub.status)}
                      </span>
                    </td>
                    <td
                      className="px-5 py-4 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectSubscription(sub)}
                          title="Düzenle"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E7E3DA] bg-white px-2.5 py-1 text-[11px] font-bold text-[#64625D] transition hover:border-[#0B5D47] hover:text-[#0B5D47]"
                        >
                          <Edit3 className="h-3 w-3" />
                          <span className="hidden sm:inline">Düzenle</span>
                        </button>
                        {sub.cancel_url && (
                          <a
                            href={sub.cancel_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#E7E3DA] bg-white px-2.5 py-1 text-[11px] font-bold text-[#141413] transition hover:border-[#0B5D47] hover:text-[#0B5D47]"
                          >
                            Yönet <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        {(sub.status === 'active' || sub.status === 'paused') && (
                          <button
                            type="button"
                            onClick={() => togglePause(sub)}
                            title={sub.status === 'paused' ? 'Aktifleştir' : 'Duraklat'}
                            className="rounded-lg p-1.5 text-[#96928A] transition hover:bg-[#F4F1EA] hover:text-[#141413]"
                          >
                            {sub.status === 'paused' ? (
                              <Play className="h-4 w-4 text-[#0B5D47]" />
                            ) : (
                              <Pause className="h-4 w-4" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(sub)}
                          title="Sil"
                          className="rounded-lg p-1.5 text-[#96928A] transition hover:bg-[#FDF0ED] hover:text-[#D94832]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>
    </div>
  );
}
