import React, { useEffect, useState } from 'react';
import { ExternalLink, Trash2, X } from 'lucide-react';
import {
  CATEGORIES,
  PAYMENT_LABEL_PRESETS,
  formatCurrency,
  formatTry,
  type BillingCycle,
  type Currency,
  type Subscription,
  type SubscriptionStatus,
} from '@loopay/shared';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ServiceLogo } from './ServiceLogo';
import { SharedPlanControl } from './SharedPlanControl';

export function EditSubscriptionModal({
  subscription,
  onClose,
  onSaved,
}: {
  subscription: Subscription | null;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const { api, activeWorkspace } = useAuth();
  const { showToast } = useToast();

  const [serviceName, setServiceName] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [amount, setAmount] = useState('0');
  const [currency, setCurrency] = useState<Currency>('TRY');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [sharedCount, setSharedCount] = useState(1);
  const [status, setStatus] = useState<SubscriptionStatus>('active');
  const [nextRenewalDate, setNextRenewalDate] = useState('');
  const [paymentLabel, setPaymentLabel] = useState('');
  const [cancelUrl, setCancelUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!subscription) return;
    setServiceName(subscription.service_name);
    setCategory(subscription.category);
    setAmount(String(subscription.amount));
    setCurrency(subscription.currency);
    setBillingCycle(subscription.billing_cycle);
    setSharedCount(Math.max(1, subscription.shared_count ?? 1));
    setStatus(subscription.status);
    setNextRenewalDate(subscription.next_renewal_date);
    setPaymentLabel(subscription.payment_label);
    setCancelUrl(subscription.cancel_url ?? '');
    setNotes(subscription.notes ?? '');
  }, [subscription]);

  if (!subscription || !activeWorkspace) return null;

  const presets = PAYMENT_LABEL_PRESETS[activeWorkspace.type];

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.updateSubscription(subscription.id, {
        service_name: serviceName.trim(),
        category,
        amount: Number(amount),
        currency,
        billing_cycle: billingCycle,
        shared_count: sharedCount,
        status,
        next_renewal_date: nextRenewalDate,
        payment_label: paymentLabel.trim(),
        cancel_url: cancelUrl.trim() || null,
        notes: notes.trim() || null,
      });
      showToast('Abonelik güncellendi.');
      await onSaved();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Güncelleme başarısız.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    try {
      await api.deleteSubscription(subscription.id);
      showToast('Abonelik silindi.');
      await onSaved();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Silme işlemi başarısız.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/35 p-2 backdrop-blur-[2px] sm:p-4">
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#E7E3DA] bg-white shadow-[0_24px_60px_-20px_rgba(20,20,19,0.22)] sm:rounded-3xl">
        <div className="flex shrink-0 items-center justify-between border-b border-[#F0ECE4] px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex items-center gap-3">
            <ServiceLogo
              name={subscription.service_name}
              logoSlug={subscription.logo_slug}
              domain={subscription.domain}
              iconKey={subscription.icon_key}
              brandColor={subscription.brand_color}
            />
            <div>
              <h2 className="text-base font-bold text-[#141413]">
                {subscription.service_name}
              </h2>
              <p className="tabular-nums text-xs text-[#64625D]">
                {(() => {
                  const sc = Math.max(1, subscription.shared_count ?? 1);
                  const share = subscription.amount / sc;
                  return sc > 1
                    ? `Kişi başı ${formatCurrency(share, subscription.currency)} • Toplam ${formatCurrency(subscription.amount, subscription.currency)} (${sc} kişi)`
                    : `${formatCurrency(subscription.amount, subscription.currency)}${
                        subscription.currency !== 'TRY'
                          ? ` ≈ ${formatTry(subscription.amount_try)}`
                          : ''
                      }`;
                })()}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-[#96928A] transition hover:bg-[#FAF8F4] hover:text-[#141413]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          id="edit-subscription-form"
          onSubmit={handleSave}
          className="scrollbar-thin min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6"
        >
          {subscription.cancel_url && (
            <a
              href={subscription.cancel_url}
              target="_blank"
              rel="noreferrer"
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#CBE0D8] bg-[#EAF3F0]/70 px-4 py-2.5 text-xs font-bold text-[#0B5D47] transition hover:bg-[#EAF3F0]"
            >
              İptal / Yönetim Sayfasına Git <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-[#64625D]">
                Servis Adı
              </label>
              <input
                type="text"
                required
                value={serviceName}
                onChange={(e) => setServiceName(e.target.value)}
                className="w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#64625D]">
                Tutar
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="tabular-nums w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#64625D]">
                Para Birimi
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as Currency)}
                className="w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
              >
                <option value="TRY">TRY (₺)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#64625D]">
                Döngü
              </label>
              <select
                value={billingCycle}
                onChange={(e) => setBillingCycle(e.target.value as BillingCycle)}
                className="w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
              >
                <option value="monthly">Aylık</option>
                <option value="yearly">Yıllık</option>
                <option value="trial">Deneme</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#64625D]">
                Durum
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as SubscriptionStatus)}
                className="w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
              >
                <option value="active">Aktif</option>
                <option value="trial">Deneme</option>
                <option value="paused">Duraklatıldı</option>
                <option value="cancelled">İptal Edildi</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#64625D]">
                Kategori
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#64625D]">
                Yenileme Tarihi
              </label>
              <input
                type="date"
                required
                value={nextRenewalDate}
                onChange={(e) => setNextRenewalDate(e.target.value)}
                className="tabular-nums w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
              />
            </div>

            <div className="sm:col-span-2">
              <SharedPlanControl
                sharedCount={sharedCount}
                onChange={setSharedCount}
                totalAmount={Number(amount) || 0}
                currency={currency}
                billingCycle={billingCycle}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-[#64625D]">
                Ödeme Kanalı / Kart Etiketi
              </label>
              <div className="scrollbar-none mb-2 flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
                {presets.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPaymentLabel(p)}
                    className={`min-h-[36px] shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition sm:min-h-0 ${
                      paymentLabel === p
                        ? 'bg-[#0B5D47] text-white'
                        : 'bg-[#F4F1EA] text-[#64625D] hover:bg-[#EBE7DF]'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <input
                type="text"
                required
                value={paymentLabel}
                onChange={(e) => setPaymentLabel(e.target.value)}
                className="w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-[#64625D]">
                İptal / Yönetim URL
              </label>
              <input
                type="url"
                value={cancelUrl}
                onChange={(e) => setCancelUrl(e.target.value)}
                className="w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-[#64625D]">
                Notlar
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
              />
            </div>
          </div>

        </form>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#F0ECE4] bg-white px-4 py-3 sm:px-6 sm:py-4">
          <button
            type="button"
            disabled={saving}
            onClick={handleDelete}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold text-[#D94832] transition hover:bg-[#FDF0ED] sm:min-h-0"
          >
            <Trash2 className="h-4 w-4" /> Sil
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-[#DDD8CE] bg-white px-4 py-2 text-xs font-semibold text-[#64625D] transition hover:bg-[#FAF8F4] sm:min-h-0"
            >
              İptal
            </button>
            <button
              type="submit"
              form="edit-subscription-form"
              disabled={saving}
              className="min-h-[44px] rounded-xl bg-[#0B5D47] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#084736] disabled:opacity-60 sm:min-h-0 sm:px-5"
            >
              {saving ? 'Kaydediliyor...' : 'Değişiklikleri Kaydet'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
