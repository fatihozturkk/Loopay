import { useMemo, useState } from 'react';
import { BellRing, CheckCircle2, ExternalLink, Mail, Search } from 'lucide-react';
import {
  formatCurrency,
  formatDateTR,
  formatDaysRemaining,
  formatTry,
  type Subscription,
} from '@loopay/shared';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ServiceLogo } from '../components/ServiceLogo';

function trialProgressBar(daysLeft: number): { widthPct: number; color: string } {
  if (daysLeft < 0) return { widthPct: 100, color: 'bg-[#C89B3C]' };
  const clamped = Math.max(0, Math.min(30, daysLeft));
  const widthPct = Math.max(12, Math.round(((30 - clamped) / 30) * 100));
  if (daysLeft <= 5) return { widthPct, color: 'bg-[#C89B3C]' };
  if (daysLeft <= 14) return { widthPct, color: 'bg-[#4A8B76]' };
  return { widthPct, color: 'bg-[#0B5D47]' };
}

const TRIAL_REMINDER_STORAGE_KEY = 'loopay_trial_2d_reminders';

function loadTrialReminders(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(TRIAL_REMINDER_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function TrialsPage({
  subscriptions,
  onSelectSubscription,
  onRefresh,
}: {
  subscriptions: Subscription[];
  onSelectSubscription: (sub: Subscription) => void;
  onRefresh: () => Promise<void>;
}) {
  const { api } = useAuth();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reminders, setReminders] = useState<Record<string, boolean>>(() => loadTrialReminders());

  const toggleTwoDayReminder = (sub: Subscription) => {
    const currentlyOn = reminders[sub.id] ?? true;
    const nextValue = !currentlyOn;
    const updated = { ...reminders, [sub.id]: nextValue };
    setReminders(updated);
    try {
      localStorage.setItem(TRIAL_REMINDER_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage quota errors
    }
    showToast(
      nextValue
        ? `${sub.service_name} için bitmeden 2 gün önce uyarı açıldı.`
        : `${sub.service_name} için 2 gün öncesi uyarısı kapatıldı.`
    );
  };

  const trials = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subscriptions
      .filter((s) => s.status === 'trial' || s.billing_cycle === 'trial')
      .filter((s) => {
        if (!q) return true;
        return s.service_name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q);
      })
      .sort((a, b) => a.days_until_renewal - b.days_until_renewal);
  }, [subscriptions, search]);

  const handleConvert = async (sub: Subscription) => {
    setBusyId(sub.id);
    try {
      await api.convertTrial(sub.id, { billing_cycle: 'monthly' });
      showToast(`${sub.service_name} aktif aylık aboneliğe çevrildi.`);
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Dönüştürme başarısız.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#141413]">
            Ücretsiz Denemeler
          </h1>
          <p className="mt-0.5 text-xs text-[#64625D]">
            Deneme sürelerini takip edin, istemediklerinizi ücret kesilmeden iptal edin.
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-[#E7E3DA] bg-white p-4 shadow-card">
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#96928A]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Denemelerde ara..."
            className="w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] py-2 pl-9 pr-3 text-xs text-[#141413] placeholder:text-[#96928A] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
          />
        </div>
      </div>

      <div className="space-y-3">
        {trials.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#DDD8CE] bg-white py-14 text-center text-sm text-[#64625D]">
            Aktif ücretsiz deneme kaydı bulunmuyor.
          </div>
        ) : (
          trials.map((sub) => {
            const bar = trialProgressBar(sub.days_until_renewal);
            const reminderEnabled = reminders[sub.id] ?? true;
            const sc = Math.max(1, sub.shared_count ?? 1);
            const shareAmount = sub.amount / sc;
            return (
              <div
                key={sub.id}
                onClick={() => onSelectSubscription(sub)}
                className="cursor-pointer rounded-2xl border border-[#E7E3DA] bg-white p-4 shadow-card transition-all duration-150 hover:border-[#CBE0D8] md:p-5"
              >
                {/* Mobile Stacked Layout (< md) */}
                <div className="flex flex-col gap-3.5 md:hidden">
                  {/* Header */}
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
                        <p className="truncate text-sm font-bold text-[#141413]">
                          {sub.service_name}
                        </p>
                        <p className="truncate text-xs text-[#64625D]">
                          {sub.category} • {sub.payment_label}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {sub.days_until_renewal < 0 ? (
                            <span className="inline-block rounded-full border border-[#EFE0BC] bg-[#FAF3E3] px-2 py-0.5 text-[10px] font-bold text-[#9A711D]">
                              Deneme bitti
                            </span>
                          ) : (
                            <span className="inline-block rounded-full border border-[#CBE0D8] bg-[#EAF3F0] px-2 py-0.5 text-[10px] font-bold text-[#0B5D47]">
                              Deneme Aktif
                            </span>
                          )}
                          {sub.source_email && (
                            <span
                              title={`Kaynak mail: ${sub.source_email}`}
                              className="inline-flex max-w-[180px] items-center gap-1 truncate rounded-full border border-[#E7E3DA] bg-[#FAF8F4] px-2 py-0.5 text-[10px] font-medium text-[#64625D]"
                            >
                              <Mail className="h-2.5 w-2.5 shrink-0 text-[#0B5D47]" />
                              <span className="truncate">{sub.source_email}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="tabular-nums text-sm font-extrabold text-[#141413]">
                        {formatCurrency(shareAmount, sub.currency)} / ay
                      </p>
                      {sc > 1 && (
                        <p className="tabular-nums text-[10px] font-medium text-[#64625D]">
                          Toplam {formatCurrency(sub.amount, sub.currency)} • {sc} kişi
                        </p>
                      )}
                      <p className="tabular-nums text-[11px] text-[#96928A]">
                        Deneme sonrası ({formatTry(sub.amount_try)})
                      </p>
                    </div>
                  </div>

                  {/* Middle: 2-column dates + progress bar + full-width toggle */}
                  <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#F0ECE4] bg-[#FAF8F4] p-3">
                    <div>
                      <p className="text-[11px] font-medium text-[#96928A]">Başlangıç</p>
                      <p className="tabular-nums mt-0.5 text-xs font-bold text-[#141413]">
                        {formatDateTR(sub.trial_start_date)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-[#96928A]">Deneme Bitiş</p>
                      <p className="tabular-nums mt-0.5 text-xs font-bold text-[#141413]">
                        {formatDateTR(sub.next_renewal_date)}
                      </p>
                    </div>
                  </div>

                  <div>
                    <p
                      className={`tabular-nums mb-1.5 text-xs font-extrabold ${
                        sub.days_until_renewal < 0 ? 'text-[#9A711D]' : 'text-[#141413]'
                      }`}
                    >
                      {formatDaysRemaining(sub.days_until_renewal, sub.status)}
                    </p>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#F0ECE4]">
                      <div
                        className={`h-full rounded-full ${bar.color}`}
                        style={{ width: `${bar.widthPct}%` }}
                      />
                    </div>
                  </div>

                  <div onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={reminderEnabled}
                      onClick={() => toggleTwoDayReminder(sub)}
                      className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                        reminderEnabled
                          ? 'border-[#CBE0D8] bg-[#EAF3F0] text-[#0B5D47]'
                          : 'border-[#E7E3DA] bg-[#FAF8F4] text-[#64625D]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <BellRing className="h-3.5 w-3.5 shrink-0" />
                        <span>Bitmeden 2 gün önce uyar</span>
                      </span>
                      <span
                        className={`inline-flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                          reminderEnabled ? 'bg-[#0B5D47]' : 'bg-[#CFC9BE]'
                        }`}
                      >
                        <span
                          className={`h-3 w-3 rounded-full bg-white shadow-sm transition-transform ${
                            reminderEnabled ? 'translate-x-3' : 'translate-x-0'
                          }`}
                        />
                      </span>
                    </button>
                  </div>

                  {/* Footer: Side-by-side full-width action buttons */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className={`grid gap-2.5 ${sub.cancel_url ? 'grid-cols-2' : 'grid-cols-1'}`}
                  >
                    <button
                      type="button"
                      disabled={busyId === sub.id}
                      onClick={() => handleConvert(sub)}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#0B5D47] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#084736] disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Aktife Çevir
                    </button>
                    {sub.cancel_url && (
                      <a
                        href={sub.cancel_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#DDD8CE] bg-white px-3 py-2 text-xs font-bold text-[#141413] transition hover:bg-[#FAF8F4]"
                      >
                        İptal Et <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                {/* Desktop Row Layout (>= md, unchanged) */}
                <div className="hidden md:flex md:items-center md:justify-between md:gap-4">
                  <div className="flex min-w-0 items-center gap-3.5 md:w-64">
                    <ServiceLogo
                      name={sub.service_name}
                      logoSlug={sub.logo_slug}
                      domain={sub.domain}
                      iconKey={sub.icon_key}
                      brandColor={sub.brand_color}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#141413]">
                        {sub.service_name}
                      </p>
                      <p className="truncate text-xs text-[#64625D]">
                        {sub.category} • {sub.payment_label}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {sub.days_until_renewal < 0 ? (
                          <span className="inline-block rounded-full border border-[#EFE0BC] bg-[#FAF3E3] px-2 py-0.5 text-[10px] font-bold text-[#9A711D]">
                            Deneme bitti
                          </span>
                        ) : (
                          <span className="inline-block rounded-full border border-[#CBE0D8] bg-[#EAF3F0] px-2 py-0.5 text-[10px] font-bold text-[#0B5D47]">
                            Deneme Aktif
                          </span>
                        )}
                        {sub.source_email && (
                          <span
                            title={`Kaynak mail: ${sub.source_email}`}
                            className="inline-flex max-w-[180px] items-center gap-1 truncate rounded-full border border-[#E7E3DA] bg-[#FAF8F4] px-2 py-0.5 text-[10px] font-medium text-[#64625D]"
                          >
                            <Mail className="h-2.5 w-2.5 shrink-0 text-[#0B5D47]" />
                            <span className="truncate">{sub.source_email}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid flex-1 grid-cols-3 gap-4">
                    <div>
                      <p className="text-[11px] font-medium text-[#96928A]">Başlangıç</p>
                      <p className="tabular-nums text-xs font-bold text-[#141413]">
                        {formatDateTR(sub.trial_start_date)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-[#96928A]">Deneme Bitiş</p>
                      <p className="tabular-nums text-xs font-bold text-[#141413]">
                        {formatDateTR(sub.next_renewal_date)}
                      </p>
                    </div>
                    <div>
                      <p
                        className={`tabular-nums mb-1.5 text-xs font-extrabold ${
                          sub.days_until_renewal < 0 ? 'text-[#9A711D]' : 'text-[#141413]'
                        }`}
                      >
                        {formatDaysRemaining(sub.days_until_renewal, sub.status)}
                      </p>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#F0ECE4]">
                        <div
                          className={`h-full rounded-full ${bar.color}`}
                          style={{ width: `${bar.widthPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div
                    className="flex flex-wrap items-center justify-end gap-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      role="switch"
                      aria-checked={reminderEnabled}
                      onClick={() => toggleTwoDayReminder(sub)}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-[11px] font-bold transition ${
                        reminderEnabled
                          ? 'border-[#CBE0D8] bg-[#EAF3F0] text-[#0B5D47]'
                          : 'border-[#E7E3DA] bg-[#FAF8F4] text-[#64625D]'
                      }`}
                    >
                      <BellRing className="h-3.5 w-3.5 shrink-0" />
                      <span>Bitmeden 2 gün önce uyar</span>
                      <span
                        className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors ${
                          reminderEnabled ? 'bg-[#0B5D47]' : 'bg-[#CFC9BE]'
                        }`}
                      >
                        <span
                          className={`h-3 w-3 rounded-full bg-white shadow-sm transition-transform ${
                            reminderEnabled ? 'translate-x-3' : 'translate-x-0'
                          }`}
                        />
                      </span>
                    </button>

                    <div className="text-right">
                      <p className="tabular-nums text-sm font-extrabold text-[#141413]">
                        {formatCurrency(shareAmount, sub.currency)} / ay
                      </p>
                      {sc > 1 && (
                        <p className="tabular-nums text-[11px] font-medium text-[#64625D]">
                          Toplam {formatCurrency(sub.amount, sub.currency)} • {sc} kişi
                        </p>
                      )}
                      <p className="tabular-nums text-[11px] text-[#96928A]">
                        Deneme sonrası ({formatTry(sub.amount_try)})
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === sub.id}
                        onClick={() => handleConvert(sub)}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#0B5D47] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#084736] disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Aktife Çevir
                      </button>
                      {sub.cancel_url && (
                        <a
                          href={sub.cancel_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-xl border border-[#DDD8CE] bg-white px-3 py-1.5 text-xs font-bold text-[#141413] transition hover:bg-[#FAF8F4]"
                        >
                          İptal Et <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
