import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Layers,
  Mail,
  MessageSquareText,
  PenLine,
  Search,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  CATEGORIES,
  PAYMENT_LABEL_PRESETS,
  formatCurrency,
  formatTry,
  getCycleLabel,
  type BillingCycle,
  type BulkSubscriptionItem,
  type CatalogPlan,
  type CatalogService,
  type Currency,
  type FxRates,
  type ParsedSubscriptionCandidate,
  type SubscriptionCreate,
  type SubscriptionStatus,
} from '@loopay/shared';
import { useAuth } from '../context/AuthContext';
import { ConnectedGmailAccountsPanel } from './ConnectedGmailAccountsPanel';
import {
  GMAIL_CONSENT_CHECKBOX_HINT,
  GMAIL_PERMISSION_MISSING_MESSAGE,
  formatGmailScanError,
  isGmailPermissionError,
} from '../lib/gmailErrors';
import { useToast } from '../context/ToastContext';
import { ServiceLogo } from './ServiceLogo';
import { SharedPlanControl } from './SharedPlanControl';

export type AddModalTab = 'quick' | 'smart_import' | 'manual';

interface QuickSelectionEntry {
  service: CatalogService;
  planId: string;
  planLabel: string;
  amount: string;
  currency: Currency;
  billingCycle: BillingCycle;
  sharedCount: number;
  nextRenewalDate: string;
  paymentLabel: string;
}

interface ReviewCandidate extends ParsedSubscriptionCandidate {
  _rowId: string;
  checked: boolean;
  payment_label: string;
}

const SAMPLE_SMS_TEXT = `4532 **** **** 9012 kartınızdan 02.12.2026 tarihinde NETFLIX.COM için 229,99 TL harcama yapılmıştır.
Your OpenAI ChatGPT Plus subscription of $20.00 was charged on 2026-12-01.
APPLE.COM/BILL iCloud+ 129,99 TL 25.11.2026
SPOTIFY AB 59,99 TL 28.11.2026`;

const SHORT_MONTHS_TR = [
  'Oca',
  'Şub',
  'Mar',
  'Nis',
  'May',
  'Haz',
  'Tem',
  'Ağu',
  'Eyl',
  'Eki',
  'Kas',
  'Ara',
];

function formatShortDayMonthTR(isoDate?: string | null): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const [, month, day] = parts;
  return `${day} ${SHORT_MONTHS_TR[month - 1] ?? ''}`.trim();
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function toMonthlyTry(
  amount: number,
  currency: Currency,
  cycle: BillingCycle,
  rates: Pick<FxRates, 'TRY' | 'USD' | 'EUR'> | null
): number {
  if (cycle === 'trial') return 0;
  const rate = currency === 'TRY' ? 1 : (rates?.[currency] ?? 1);
  const inTry = amount * rate;
  return cycle === 'yearly' ? inTry / 12 : inTry;
}

function confidenceBadge(conf: ParsedSubscriptionCandidate['confidence']) {
  if (conf === 'high') {
    return (
      <span className="rounded-full bg-[#EAF3F0] px-2 py-0.5 text-[10px] font-bold text-[#0B5D47]">
        Yüksek Eşleşme
      </span>
    );
  }
  if (conf === 'medium') {
    return (
      <span className="rounded-full bg-[#F4F1EA] px-2 py-0.5 text-[10px] font-bold text-[#141413]">
        Katalog Eşleşmesi
      </span>
    );
  }
  return (
    <span className="rounded-full bg-[#FAF3E3] px-2 py-0.5 text-[10px] font-bold text-[#9A711D]">
      Tahmini
    </span>
  );
}

export function AddSubscriptionModal({
  open,
  initialTab = 'quick',
  defaultCycle = 'monthly',
  onClose,
  onCreated,
}: {
  open: boolean;
  initialTab?: AddModalTab;
  defaultCycle?: BillingCycle;
  onClose: () => void;
  onCreated: () => Promise<void> | void;
}) {
  const {
    api,
    user,
    activeWorkspace,
    googleConfigured,
    gmailScopeMissing,
    setGmailScopeMissing,
    startGoogleLogin,
    refreshConnectedAccounts,
  } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<AddModalTab>(initialTab);
  const [catalog, setCatalog] = useState<CatalogService[]>([]);
  const [fxRates, setFxRates] = useState<FxRates | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Tab 1: 2-Step Quick Select Wizard
  const [quickStep, setQuickStep] = useState<1 | 2>(1);
  const [quickQuery, setQuickQuery] = useState('');
  const [quickCategory, setQuickCategory] = useState<string>('all');
  const [quickPaymentLabel, setQuickPaymentLabel] = useState('Sanal Kart');
  const [selections, setSelections] = useState<Record<string, QuickSelectionEntry>>({});

  // Tab 2: Smart Import
  const [importMode, setImportMode] = useState<'gmail' | 'text' | 'file'>('gmail');
  const [rawText, setRawText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [parsedFilename, setParsedFilename] = useState<string | null>(null);
  const [scannedLinesCount, setScannedLinesCount] = useState<number | null>(null);
  const [candidates, setCandidates] = useState<ReviewCandidate[]>([]);
  const [gmailPermissionError, setGmailPermissionError] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Tab 3: Manual entry
  const [manualName, setManualName] = useState('');
  const [manualCategory, setManualCategory] = useState(CATEGORIES[0]);
  const [manualAmount, setManualAmount] = useState('199.90');
  const [manualCurrency, setManualCurrency] = useState<Currency>('TRY');
  const [manualCycle, setManualCycle] = useState<BillingCycle>(defaultCycle);
  const [manualSharedCount, setManualSharedCount] = useState(1);
  const [manualStatus, setManualStatus] = useState<SubscriptionStatus>(
    defaultCycle === 'trial' ? 'trial' : 'active'
  );
  const [manualDate, setManualDate] = useState(addDaysIso(14));
  const [manualPaymentLabel, setManualPaymentLabel] = useState('Sanal Kart');
  const [manualCancelUrl, setManualCancelUrl] = useState('');
  const [manualNotes, setManualNotes] = useState('');

  useEffect(() => {
    if (!open || !activeWorkspace) return;
    const defaultLabel = activeWorkspace.type === 'business' ? 'Şirket Kartı' : 'Sanal Kart';
    setActiveTab(initialTab);
    setQuickStep(1);
    setQuickPaymentLabel(defaultLabel);
    setManualPaymentLabel(defaultLabel);
    setManualCycle(defaultCycle);
    setManualSharedCount(1);
    setManualStatus(defaultCycle === 'trial' ? 'trial' : 'active');
    setSelections({});
    setCandidates([]);
    setParsedFilename(null);
    setScannedLinesCount(null);
    setGmailPermissionError(false);
    api
      .listCatalog({ workspace_type: activeWorkspace.type })
      .then(setCatalog)
      .catch(() => {});
    api
      .getFxRates()
      .then(setFxRates)
      .catch(() => {});
    void refreshConnectedAccounts().catch(() => {});
  }, [open, activeWorkspace, initialTab, defaultCycle, api, refreshConnectedAccounts]);

  const filteredCatalog = useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    return catalog.filter((item) => {
      if (quickCategory !== 'all' && item.category !== quickCategory) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.plans.some((p) => p.label.toLowerCase().includes(q))
      );
    });
  }, [catalog, quickQuery, quickCategory]);

  const catalogCategories = useMemo(() => {
    const unique = Array.from(new Set(catalog.map((c) => c.category)));
    return ['all', ...unique];
  }, [catalog]);

  const selectedEntries = useMemo(() => Object.values(selections), [selections]);

  const selectedMonthlyEstimateTry = useMemo(() => {
    return selectedEntries.reduce((sum, entry) => {
      const amt = (Number(entry.amount) || 0) / Math.max(1, entry.sharedCount || 1);
      return sum + toMonthlyTry(amt, entry.currency, entry.billingCycle, fxRates);
    }, 0);
  }, [selectedEntries, fxRates]);

  if (!open || !activeWorkspace) return null;

  const presets = PAYMENT_LABEL_PRESETS[activeWorkspace.type];

  const toggleCatalogCard = (service: CatalogService) => {
    if (selections[service.id]) {
      const remainingCount = Object.keys(selections).length - 1;
      setSelections((prev) => {
        const copy = { ...prev };
        delete copy[service.id];
        return copy;
      });
      if (remainingCount === 0) {
        setQuickStep(1);
      }
      return;
    }

    const firstPlan: CatalogPlan | undefined = service.plans[0];
    const amt = firstPlan ? firstPlan.amount : service.default_amount;
    const cur = firstPlan ? firstPlan.currency : service.default_currency;
    const cyc = firstPlan ? firstPlan.billing_cycle : service.default_cycle;
    setSelections((prev) => ({
      ...prev,
      [service.id]: {
        service,
        planId: firstPlan?.id ?? 'custom',
        planLabel: firstPlan?.label ?? getCycleLabel(cyc),
        amount: String(amt),
        currency: cur,
        billingCycle: cyc,
        sharedCount: 1,
        nextRenewalDate: addDaysIso(cyc === 'yearly' ? 30 : 14),
        paymentLabel: quickPaymentLabel,
      },
    }));
  };

  const applyGlobalPaymentLabel = (label: string) => {
    setQuickPaymentLabel(label);
    setSelections((prev) => {
      const next: Record<string, QuickSelectionEntry> = {};
      for (const [id, entry] of Object.entries(prev)) {
        next[id] = { ...entry, paymentLabel: label };
      }
      return next;
    });
  };

  const applyPlanToSelection = (serviceId: string, plan: CatalogPlan) => {
    setSelections((prev) => {
      const current = prev[serviceId];
      if (!current) return prev;
      return {
        ...prev,
        [serviceId]: {
          ...current,
          planId: plan.id,
          planLabel: plan.label,
          amount: String(plan.amount),
          currency: plan.currency,
          billingCycle: plan.billing_cycle,
        },
      };
    });
  };

  const updateSelectionField = (
    serviceId: string,
    patch: Partial<
      Pick<QuickSelectionEntry, 'amount' | 'nextRenewalDate' | 'paymentLabel' | 'sharedCount'>
    >
  ) => {
    setSelections((prev) => {
      const current = prev[serviceId];
      if (!current) return prev;
      return {
        ...prev,
        [serviceId]: { ...current, ...patch },
      };
    });
  };

  const handleBulkSave = async () => {
    if (selectedEntries.length === 0) {
      showToast('En az bir servis seçin.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const items: BulkSubscriptionItem[] = selectedEntries.map((entry) => ({
        service_name: entry.service.name,
        catalog_id: entry.service.id,
        category: entry.service.category,
        amount: Math.max(0, Number(entry.amount) || 0),
        currency: entry.currency,
        billing_cycle: entry.billingCycle,
        shared_count: Math.max(1, entry.sharedCount || 1),
        status: entry.billingCycle === 'trial' ? 'trial' : 'active',
        next_renewal_date: entry.nextRenewalDate || addDaysIso(14),
        payment_label: entry.paymentLabel.trim() || quickPaymentLabel.trim() || presets[0],
        cancel_url: entry.service.cancel_url,
        icon_key: entry.service.icon_key,
        brand_color: entry.service.brand_color,
      }));
      const res = await api.bulkCreateSubscriptions({
        workspace_id: activeWorkspace.id,
        items,
      });
      showToast(`${res.created_count} abonelik çalışma alanına eklendi.`);
      await onCreated();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Toplu ekleme başarısız.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const mapParsedCandidates = (list: ParsedSubscriptionCandidate[]): ReviewCandidate[] => {
    const defaultLabel = activeWorkspace.type === 'business' ? 'Şirket Kartı' : 'Sanal Kart';
    return list.map((c, idx) => ({
      ...c,
      _rowId: `${c.service_name}-${c.source_email ?? 'local'}-${idx}-${Date.now()}`,
      checked: true,
      payment_label: defaultLabel,
    }));
  };

  const handleAnalyzeText = async () => {
    if (!rawText.trim()) {
      showToast('Lütfen analiz edilecek SMS veya fatura metnini yapıştırın.', 'error');
      return;
    }
    setParsing(true);
    try {
      const res = await api.parseImportText(rawText);
      setParsedFilename(null);
      setScannedLinesCount(res.total_lines_scanned);
      setCandidates(mapParsedCandidates(res.candidates));
      if (res.candidates.length === 0) {
        showToast('Metin içinde abonelik kaydı bulunamadı.', 'error');
      } else {
        showToast(`${res.candidates.length} aday abonelik ayıklandı.`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Metin analiz edilemedi.', 'error');
    } finally {
      setParsing(false);
    }
  };

  const handleAnalyzeFile = async (file: File) => {
    setParsing(true);
    try {
      const res = await api.parseImportFile(file);
      setParsedFilename(res.filename ?? file.name);
      setScannedLinesCount(res.total_lines_scanned);
      setCandidates(mapParsedCandidates(res.candidates));
      if (res.candidates.length === 0) {
        showToast('Dosyada eşleşen abonelik bulunamadı.', 'error');
      } else {
        showToast(`${file.name} dosyasından ${res.candidates.length} abonelik bulundu.`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Dosya çözümlenemedi.', 'error');
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleScanGmail = async (accountId?: string) => {
    setParsing(true);
    setGmailPermissionError(false);
    try {
      const res = await api.scanGmail(accountId);
      setGmailScopeMissing(false);
      setParsedFilename('Gmail Satın Almalar');
      setScannedLinesCount(res.total_lines_scanned);
      setCandidates(mapParsedCandidates(res.candidates));
      if (res.candidates.length === 0) {
        showToast('Son dönemde yeni veya tekrarlanan abonelik makbuzu bulunamadı.');
      } else {
        showToast(`Gmail taramasında ${res.candidates.length} abonelik tespit edildi.`);
      }
    } catch (err) {
      if (isGmailPermissionError(err)) {
        setGmailPermissionError(true);
        setGmailScopeMissing(true);
      }
      showToast(formatGmailScanError(err, 'Gmail taranamadı.'), 'error');
    } finally {
      setParsing(false);
    }
  };

  const checkedCandidates = candidates.filter((c) => c.checked);

  const handleConfirmImport = async () => {
    if (checkedCandidates.length === 0) {
      showToast('Eklemek için en az bir satır işaretleyin.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const items: BulkSubscriptionItem[] = checkedCandidates.map((c) => {
        const isTrial =
          c.intent === 'FREE_TRIAL' || c.status === 'trial' || c.billing_cycle === 'trial';
        const effectiveEndDate =
          (isTrial
            ? c.trial_end_date || c.suggested_next_renewal_date
            : c.suggested_next_renewal_date) || addDaysIso(30);
        return {
          service_name: c.service_name.trim() || 'Abonelik',
          catalog_id: c.catalog_id,
          category: c.category || 'Diğer',
          amount: Math.max(0, Number(c.amount) || 0),
          currency: c.currency,
          billing_cycle: c.billing_cycle,
          status: isTrial ? 'trial' : (c.status ?? 'active'),
          next_renewal_date: effectiveEndDate,
          trial_start_date: isTrial ? (c.trial_start_date ?? c.detected_date ?? null) : null,
          trial_end_date: isTrial ? effectiveEndDate : null,
          payment_label: c.payment_label.trim() || presets[0],
          cancel_url: c.cancel_url,
          icon_key: c.icon_key,
          brand_color: c.brand_color,
          previous_amount: c.price_hike ? c.price_hike.previous_amount : null,
          price_changed_at: c.price_hike?.detected_at ?? null,
          price_history:
            c.price_history && c.price_history.length > 0 ? c.price_history : undefined,
          source_email: c.source_email ?? null,
        };
      });
      const res = await api.bulkCreateSubscriptions({
        workspace_id: activeWorkspace.id,
        items,
      });
      showToast(`${res.created_count} abonelik onaylanarak eklendi.`);
      await onCreated();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'İçe aktarma başarısız.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim()) {
      showToast('Lütfen servis adı girin.', 'error');
      return;
    }
    const parsedAmount = Number(manualAmount);
    if (Number.isNaN(parsedAmount) || parsedAmount < 0) {
      showToast('Geçerli bir tutar girin.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const payload: SubscriptionCreate = {
        workspace_id: activeWorkspace.id,
        service_name: manualName.trim(),
        catalog_id: null,
        category: manualCategory,
        amount: parsedAmount,
        currency: manualCurrency,
        billing_cycle: manualCycle,
        shared_count: Math.max(1, manualSharedCount || 1),
        status: manualCycle === 'trial' ? 'trial' : manualStatus,
        next_renewal_date: manualDate,
        trial_start_date: manualCycle === 'trial' ? addDaysIso(0) : null,
        payment_label: manualPaymentLabel.trim() || presets[0],
        cancel_url: manualCancelUrl.trim() || null,
        notes: manualNotes.trim() || null,
      };
      await api.createSubscription(payload);
      showToast(`${manualName.trim()} başarıyla eklendi.`);
      await onCreated();
      setManualName('');
      setManualSharedCount(1);
      setManualNotes('');
      setManualCancelUrl('');
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Kayıt başarısız oldu.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/35 p-2 backdrop-blur-[2px] sm:p-5">
      <div className="flex h-[90dvh] max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#E7E3DA] bg-white shadow-[0_24px_60px_-20px_rgba(20,20,19,0.22)] sm:h-[88vh] sm:max-h-[800px] sm:rounded-3xl">
        {/* Header + 3 Tabs */}
        <div className="shrink-0 border-b border-[#F0ECE4] bg-white px-4 pt-4 pb-3 sm:px-6 sm:pt-5 sm:pb-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-extrabold tracking-tight text-[#141413]">
                  Abonelik Ekle
                </h2>
                <span className="rounded-full border border-[#CBE0D8] bg-[#EAF3F0] px-2.5 py-0.5 text-[11px] font-bold text-[#0B5D47]">
                  {activeWorkspace.type === 'business' ? 'Kurumsal Çalışma Alanı' : 'Şahsi Çalışma Alanı'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#64625D]">
                Katalogdan çoklu seçin, SMS/ekstreden otomatik ayıklayın veya özel abonelik tanımlayın.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-[#96928A] transition hover:bg-[#FAF8F4] hover:text-[#141413]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-1 rounded-2xl border border-[#E2DDD3] bg-[#EBE7DF] p-1 sm:mt-4 sm:gap-1.5 sm:p-1.5">
            {(
              [
                { id: 'quick' as const, label: 'Hızlı Seçim', icon: Layers, hint: '2 dokunuşta toplu' },
                { id: 'smart_import' as const, label: 'Akıllı İçe Aktar', icon: Sparkles, hint: 'Gmail / SMS / PDF' },
                { id: 'manual' as const, label: 'Manuel Ekle', icon: PenLine, hint: 'Özel abonelik' },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-left transition sm:min-h-0 sm:gap-2 sm:px-3 ${
                    active
                      ? 'bg-white text-[#141413] shadow-[0_1px_2px_rgba(20,20,19,0.08)]'
                      : 'text-[#64625D] hover:text-[#141413]'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4 ${active ? 'text-[#0B5D47]' : 'text-[#96928A]'}`} />
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-bold sm:text-xs">{t.label}</p>
                    <p className={`hidden truncate text-[10px] sm:block ${active ? 'text-[#64625D]' : 'text-[#96928A]'}`}>
                      {t.hint}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        {activeTab === 'quick' ? (
          quickStep === 1 ? (
            /* STEP 1: Servisleri Seç (Full-Height Spacious Catalog) */
            <div className="flex min-h-0 flex-1 flex-col bg-[#F7F5F0]/75">
              {/* Sticky Search + Category Pills */}
              <div className="shrink-0 space-y-2.5 border-b border-[#E7E3DA] bg-white/95 px-4 py-3 backdrop-blur sm:space-y-3 sm:px-6 sm:py-4">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#96928A]" />
                  <input
                    type="text"
                    value={quickQuery}
                    onChange={(e) => setQuickQuery(e.target.value)}
                    placeholder="Servis veya plan ara (örn. Netflix, Ultimate, 2 TB, Exxenspor, Cursor)..."
                    className="w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] py-2.5 pl-10 pr-4 text-xs font-medium text-[#141413] placeholder:text-[#96928A] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
                  />
                </div>

                <div className="scrollbar-none flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
                  {catalogCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setQuickCategory(cat)}
                      className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold transition sm:py-1 ${
                        quickCategory === cat
                          ? 'bg-[#0B5D47] text-white'
                          : 'bg-[#F4F1EA] text-[#64625D] hover:bg-[#EBE7DF] hover:text-[#141413]'
                      }`}
                    >
                      {cat === 'all' ? 'Tümü' : cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Spacious 3-Column Fixed-Height Catalog Grid */}
              <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
                {filteredCatalog.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#DDD8CE] bg-white py-14 text-center text-xs text-[#64625D]">
                    Aramanızla eşleşen servis veya plan bulunamadı.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredCatalog.map((service) => {
                      const sel = selections[service.id];
                      const isSelected = Boolean(sel);
                      return (
                        <button
                          key={service.id}
                          type="button"
                          onClick={() => toggleCatalogCard(service)}
                          className={`flex h-[100px] w-full flex-col justify-between rounded-2xl border p-4 text-left transition ${
                            isSelected
                              ? 'border-[#0B5D47] bg-[#EAF3F0]/45 shadow-card ring-2 ring-[#0B5D47]/15'
                              : 'border-[#E7E3DA] bg-white hover:border-[#CBE0D8] hover:shadow-card'
                          }`}
                        >
                          <div className="flex w-full items-start justify-between gap-2.5">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <ServiceLogo
                                name={service.name}
                                logoSlug={service.logo_slug}
                                domain={service.domain}
                                iconKey={service.icon_key}
                                brandColor={service.brand_color}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <p className="truncate text-xs font-extrabold text-[#141413]">
                                  {service.name}
                                </p>
                                <p className="truncate text-[11px] text-[#64625D]">
                                  {service.category}
                                </p>
                              </div>
                            </div>

                            <div
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
                                isSelected
                                  ? 'border-[#0B5D47] bg-[#0B5D47] text-white'
                                  : 'border-[#DDD8CE] bg-[#FAF9F6]'
                              }`}
                            >
                              {isSelected && <Check className="h-3 w-3" />}
                            </div>
                          </div>

                          <div className="flex w-full items-center justify-between gap-2 text-[11px]">
                            <span className="truncate font-medium text-[#96928A]">
                              {service.plans.length > 1
                                ? `${service.plans.length} plan`
                                : getCycleLabel(service.default_cycle)}
                            </span>
                            <span className="tabular-nums shrink-0 font-extrabold text-[#141413]">
                              {formatCurrency(service.default_amount, service.default_currency)}
                              <span className="ml-0.5 text-[10px] font-medium text-[#96928A]">
                                /{service.default_cycle === 'yearly' ? 'yıl' : 'ay'}
                              </span>
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* STEP 2: Plan & Ödeme Ayarla (Clean Vertical List, Zero Horizontal Scroll) */
            <div className="flex min-h-0 flex-1 flex-col bg-[#F7F5F0]/75">
              {/* Step Indicator + Global Default Payment Channel */}
              <div className="shrink-0 space-y-2.5 border-b border-[#E7E3DA] bg-white px-4 py-3 sm:space-y-3 sm:px-6 sm:py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setQuickStep(1)}
                      className="text-[#96928A] transition hover:text-[#141413]"
                    >
                      1. Servis Seçimi
                    </button>
                    <span className="text-[#DDD8CE]">→</span>
                    <span className="rounded-full border border-[#CBE0D8] bg-[#EAF3F0] px-2.5 py-0.5 text-[#0B5D47]">
                      2. Plan & Tarih
                    </span>
                  </div>
                  <span className="tabular-nums text-xs font-semibold text-[#64625D]">
                    {selectedEntries.length} servis yapılandırılıyor
                  </span>
                </div>

                <div className="scrollbar-none flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
                  <span className="mr-1 shrink-0 text-[11px] font-bold text-[#64625D]">
                    Varsayılan Kanal:
                  </span>
                  {presets.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => applyGlobalPaymentLabel(preset)}
                      className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition sm:py-1 ${
                        quickPaymentLabel === preset
                          ? 'bg-[#0B5D47] text-white'
                          : 'bg-[#F4F1EA] text-[#64625D] hover:bg-[#EBE7DF]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Vertical Configuration Cards */}
              <div className="scrollbar-thin min-h-0 flex-1 space-y-3.5 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
                {selectedEntries.map((entry) => (
                  <div
                    key={entry.service.id}
                    className="rounded-2xl border border-[#E7E3DA] bg-white p-4 shadow-card sm:p-5"
                  >
                    {/* Card Header */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <ServiceLogo
                          name={entry.service.name}
                          logoSlug={entry.service.logo_slug}
                          domain={entry.service.domain}
                          iconKey={entry.service.icon_key}
                          brandColor={entry.service.brand_color}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-extrabold text-[#141413]">
                            {entry.service.name}
                          </p>
                          <p className="truncate text-xs text-[#64625D]">
                            {entry.service.category}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <select
                          value={entry.paymentLabel}
                          onChange={(e) =>
                            updateSelectionField(entry.service.id, {
                              paymentLabel: e.target.value,
                            })
                          }
                          aria-label={`${entry.service.name} ödeme kanalı`}
                          className="rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-semibold text-[#141413] outline-none focus:border-[#0B5D47] focus:bg-white"
                        >
                          {presets.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => toggleCatalogCard(entry.service)}
                          title={`${entry.service.name} kaldır`}
                          className="rounded-xl p-1.5 text-[#96928A] transition hover:bg-[#FDF0ED] hover:text-[#D94832]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Wrapping Plan Pills + Aligned Amount & Date Row */}
                    <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                      <div className="min-w-0 flex-1">
                        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#96928A]">
                          Plan Seçimi
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {entry.service.plans.map((plan) => {
                            const selectedPlan = entry.planId === plan.id;
                            return (
                              <button
                                key={plan.id}
                                type="button"
                                onClick={() => applyPlanToSelection(entry.service.id, plan)}
                                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                                  selectedPlan
                                    ? 'border-[#0B5D47] bg-[#0B5D47] text-white shadow-sm'
                                    : 'border-[#E7E3DA] bg-[#FAF9F6] text-[#141413] hover:border-[#0B5D47] hover:bg-white'
                                }`}
                              >
                                <span className="font-bold">{plan.label}</span>
                                <span
                                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                                    selectedPlan
                                      ? 'bg-white/15 text-white'
                                      : 'bg-[#EAF3F0] text-[#0B5D47]'
                                  }`}
                                >
                                  {getCycleLabel(plan.billing_cycle)}
                                </span>
                                <span
                                  className={`tabular-nums font-extrabold ${
                                    selectedPlan ? 'text-white' : 'text-[#141413]'
                                  }`}
                                >
                                  {formatCurrency(plan.amount, plan.currency)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 sm:w-auto sm:shrink-0">
                        <div>
                          <label className="mb-1 block text-[11px] font-bold text-[#64625D]">
                            Tutar ({entry.currency})
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={entry.amount}
                            onChange={(e) =>
                              updateSelectionField(entry.service.id, {
                                amount: e.target.value,
                              })
                            }
                            aria-label={`${entry.service.name} tutar`}
                            className="tabular-nums w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-xs font-bold text-[#141413] outline-none focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15 sm:w-32"
                          />
                          {entry.billingCycle === 'yearly' && (
                            <p className="tabular-nums mt-1 text-[10px] font-medium text-[#64625D]">
                              ≈{' '}
                              {formatCurrency(
                                (Number(entry.amount) || 0) / 12,
                                entry.currency
                              )}{' '}
                              / ay
                            </p>
                          )}
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-bold text-[#64625D]">
                            Sonraki Ödeme Tarihi
                          </label>
                          <input
                            type="date"
                            value={entry.nextRenewalDate}
                            onChange={(e) =>
                              updateSelectionField(entry.service.id, {
                                nextRenewalDate: e.target.value,
                              })
                            }
                            aria-label={`${entry.service.name} sonraki ödeme tarihi`}
                            className="tabular-nums w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-xs font-semibold text-[#141413] outline-none focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15 sm:w-36"
                          />
                        </div>
                      </div>
                    </div>
                    {/* Shared plan splitting control */}
                    <div className="mt-3.5 border-t border-[#F0ECE4] pt-3.5">
                      <SharedPlanControl
                        compact
                        sharedCount={entry.sharedCount}
                        onChange={(nextCount) =>
                          updateSelectionField(entry.service.id, { sharedCount: nextCount })
                        }
                        totalAmount={Number(entry.amount) || 0}
                        currency={entry.currency}
                        billingCycle={entry.billingCycle}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )
        ) : (
          <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto bg-[#F7F5F0]/75 p-4 sm:p-6">
          {/* TAB 2: Smart Import (Gmail / Text / SMS & PDF / CSV) */}
          {activeTab === 'smart_import' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E7E3DA] bg-white p-3 shadow-card sm:p-4">
                <div className="scrollbar-none flex w-full flex-nowrap gap-1 overflow-x-auto rounded-xl border border-[#E2DDD3] bg-[#EBE7DF] p-1 sm:inline-flex sm:w-auto sm:flex-wrap sm:overflow-visible">
                  <button
                    type="button"
                    onClick={() => setImportMode('gmail')}
                    className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition sm:min-h-0 ${
                      importMode === 'gmail'
                        ? 'bg-white text-[#141413] shadow-[0_1px_2px_rgba(20,20,19,0.08)]'
                        : 'text-[#64625D] hover:text-[#141413]'
                    }`}
                  >
                    <Mail className="h-3.5 w-3.5 text-[#0B5D47]" />
                    Gmail&apos;den Otomatik Tara
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportMode('text')}
                    className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition sm:min-h-0 ${
                      importMode === 'text'
                        ? 'bg-white text-[#141413] shadow-[0_1px_2px_rgba(20,20,19,0.08)]'
                        : 'text-[#64625D] hover:text-[#141413]'
                    }`}
                  >
                    <MessageSquareText className="h-3.5 w-3.5" />
                    Metin / SMS Yapıştır
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportMode('file')}
                    className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition sm:min-h-0 ${
                      importMode === 'file'
                        ? 'bg-white text-[#141413] shadow-[0_1px_2px_rgba(20,20,19,0.08)]'
                        : 'text-[#64625D] hover:text-[#141413]'
                    }`}
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    Ekstre Yükle (PDF / CSV)
                  </button>
                </div>

                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#0B5D47]">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>Ham metin ve dosyalar sunucuda saklanmaz</span>
                </div>
              </div>

              {importMode === 'gmail' ? (
                <div className="space-y-4 rounded-2xl border border-[#E7E3DA] bg-white p-5 shadow-card">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#CBE0D8] bg-[#EAF3F0] text-[#0B5D47]">
                        <Mail className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-extrabold text-[#141413]">
                            Gmail Fatura ve Abonelik Taraması
                          </h3>
                          {user?.gmail_connected ? (
                            <span className="rounded-full bg-[#EAF3F0] px-2 py-0.5 text-[10px] font-bold text-[#0B5D47]">
                              Bağlı ({user.email})
                            </span>
                          ) : (
                            <span className="rounded-full bg-[#F4F1EA] px-2 py-0.5 text-[10px] font-bold text-[#64625D]">
                              Bağlı Değil
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[#64625D]">
                          Son 365 gün içindeki Gmail Satın Almalar (en fazla 80 makbuz) anlık
                          olarak bellekte taranır; tekrarlanan ödemeler ve abonelik makbuzları
                          otomatik ayrıştırılır. Hiçbir e-posta metni veya kart numarası saklanmaz.
                        </p>
                      </div>
                    </div>
                  </div>

                  {gmailPermissionError || gmailScopeMissing ? (
                    <div className="space-y-2.5 rounded-xl border border-[#F0C7BE] bg-[#FDF4F2] px-4 py-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-extrabold text-[#B93824]">
                            Gmail okuma izni eksik
                          </p>
                          <p className="mt-0.5 text-xs leading-relaxed text-[#7F2A1D]">
                            {GMAIL_PERMISSION_MISSING_MESSAGE}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={!googleConfigured}
                          onClick={() => startGoogleLogin({ openImport: true })}
                          className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#0B5D47] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#084736] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          Gmail&apos;i Yeniden Bağla
                        </button>
                      </div>
                      <p className="text-[11px] font-medium text-[#7F2A1D]">
                        {GMAIL_CONSENT_CHECKBOX_HINT}
                      </p>
                    </div>
                  ) : user?.gmail_connected ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#CBE0D8] bg-[#EAF3F0]/55 px-4 py-3">
                      <p className="text-xs font-medium text-[#0B5D47]">
                        Salt okunur Gmail bağlantınız hazır. Satın alma ve abonelik makbuzlarını
                        tek tıkla analiz edebilirsiniz.
                      </p>
                      <button
                        type="button"
                        disabled={parsing}
                        onClick={() => void handleScanGmail()}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#0B5D47] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#084736] disabled:opacity-60"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {parsing ? 'Gmail Taranıyor...' : 'Tüm Bağlı Mailleri Tara'}
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2 rounded-xl border border-[#E7E3DA] bg-[#FAF8F4] px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs text-[#64625D]">
                          {googleConfigured
                            ? 'Gmail kutunuzu taramak için Google hesabınızla salt okunur izin verin.'
                            : 'Google OAuth henüz yapılandırılmadı (backend/.env içine GOOGLE_CLIENT_ID ekleyin).'}
                        </p>
                        <button
                          type="button"
                          disabled={!googleConfigured}
                          onClick={() => startGoogleLogin({ openImport: true })}
                          className="inline-flex items-center gap-2 rounded-xl bg-[#0B5D47] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#084736] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          Google ile Bağlan ve Tara
                        </button>
                      </div>
                      {googleConfigured && (
                        <p className="text-[11px] text-[#64625D] sm:text-right">
                          {GMAIL_CONSENT_CHECKBOX_HINT}
                        </p>
                      )}
                    </div>
                  )}

                  <ConnectedGmailAccountsPanel
                    onScanAccount={handleScanGmail}
                    onAccountDisconnected={onCreated}
                    parsing={parsing}
                    openImportOnLink={true}
                  />
                </div>
              ) : importMode === 'text' ? (
                <div className="space-y-3 rounded-2xl border border-[#E7E3DA] bg-white p-4 shadow-card">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-[#141413]">
                      Banka SMS, Kart Harcama Bildirimi veya Fatura Metni
                    </label>
                    <button
                      type="button"
                      onClick={() => setRawText(SAMPLE_SMS_TEXT)}
                      className="rounded-lg border border-[#CBE0D8] bg-[#EAF3F0] px-2.5 py-1 text-[11px] font-bold text-[#0B5D47] transition hover:bg-[#DCECE6]"
                    >
                      Örnek SMS Doldur
                    </button>
                  </div>
                  <textarea
                    rows={5}
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    placeholder="Örn. ... kartınızdan 02.12.2026 tarihinde NETFLIX.COM için 229,99 TL harcama yapılmıştır."
                    className="w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] p-3 text-xs leading-relaxed text-[#141413] placeholder:text-[#96928A] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={parsing}
                      onClick={handleAnalyzeText}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#0B5D47] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#084736] disabled:opacity-60"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {parsing ? 'Analiz Ediliyor...' : 'Analiz Et'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 rounded-2xl border border-[#E7E3DA] bg-white p-4 shadow-card">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.csv"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleAnalyzeFile(f);
                    }}
                    className="hidden"
                  />
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOver(false);
                      const f = e.dataTransfer.files?.[0];
                      if (f) void handleAnalyzeFile(f);
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
                      dragOver
                        ? 'border-[#0B5D47] bg-[#EAF3F0]/60'
                        : 'border-[#DDD8CE] bg-[#FAF9F6] hover:border-[#0B5D47]/60'
                    }`}
                  >
                    <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-[#CBE0D8] bg-[#EAF3F0] text-[#0B5D47]">
                      {parsing ? <FileText className="h-5 w-5 animate-pulse" /> : <Upload className="h-5 w-5" />}
                    </div>
                    <p className="text-sm font-bold text-[#141413]">
                      {parsing
                        ? 'Ekstre taranıyor...'
                        : 'PDF veya CSV ekstrenizi sürükleyip bırakın ya da seçin'}
                    </p>
                    <p className="mt-1 text-xs text-[#64625D]">
                      Dosyanız sunucuda saklanmaz, yalnızca abonelikleri ayıklamak için anlık işlenir.
                    </p>
                  </div>
                </div>
              )}

              {/* Review Checklist */}
              {scannedLinesCount !== null && (
                <div className="rounded-2xl border border-[#E7E3DA] bg-white p-4 shadow-card">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-[#141413]">
                        Ayıklanan Abonelik Adayları
                      </h3>
                      <p className="tabular-nums text-[11px] text-[#64625D]">
                        {parsedFilename ? `${parsedFilename} • ` : ''}
                        {scannedLinesCount} satır tarandı, {candidates.length} aday bulundu
                      </p>
                    </div>
                    {candidates.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const allChecked = checkedCandidates.length === candidates.length;
                          setCandidates((prev) =>
                            prev.map((c) => ({ ...c, checked: !allChecked }))
                          );
                        }}
                        className="text-xs font-bold text-[#0B5D47] hover:underline"
                      >
                        {checkedCandidates.length === candidates.length
                          ? 'Tümünü Kaldır'
                          : 'Tümünü Seç'}
                      </button>
                    )}
                  </div>

                  {candidates.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[#64625D]">
                      Abonelik eşleşmesi bulunamadı. Farklı bir metin veya ekstre deneyebilirsiniz.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {candidates.map((cand) => (
                        <div
                          key={cand._rowId}
                          className={`rounded-xl border p-3 transition ${
                            cand.checked
                              ? 'border-[#CBE0D8] bg-[#EAF3F0]/30'
                              : 'border-[#F0ECE4] opacity-60'
                          }`}
                        >
                          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                            <label className="flex min-h-[44px] min-w-0 cursor-pointer items-start gap-3 sm:min-h-0 sm:flex-1 sm:items-center">
                              <input
                                type="checkbox"
                                checked={cand.checked}
                                onChange={(e) =>
                                  setCandidates((prev) =>
                                    prev.map((item) =>
                                      item._rowId === cand._rowId
                                        ? { ...item, checked: e.target.checked }
                                        : item
                                    )
                                  )
                                }
                                className="mt-0.5 h-5 w-5 shrink-0 accent-[#0B5D47] sm:mt-0 sm:h-4 sm:w-4"
                              />
                              <ServiceLogo
                                name={cand.service_name}
                                logoSlug={cand.logo_slug}
                                domain={cand.domain}
                                iconKey={cand.icon_key}
                                brandColor={cand.brand_color}
                                size="sm"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                                  <span className="truncate text-xs font-extrabold text-[#141413]">
                                    {cand.service_name}
                                  </span>
                                  {cand.intent === 'FREE_TRIAL' || cand.status === 'trial' ? (
                                    (() => {
                                      const endLabel = formatShortDayMonthTR(
                                        cand.trial_end_date ?? cand.suggested_next_renewal_date
                                      );
                                      return (
                                        <span className="tabular-nums rounded-full border border-[#EFE0BC] bg-[#FAF3E3] px-2 py-0.5 text-[10px] font-bold text-[#9A711D]">
                                          Ücretsiz Deneme
                                          {endLabel ? ` • Bitiş: ${endLabel}` : ''}
                                        </span>
                                      );
                                    })()
                                  ) : cand.detection_reason === 'recurring' ||
                                    (cand.occurrences_count ?? 1) >= 2 ? (
                                    <span className="tabular-nums rounded-full bg-[#EAF3F0] px-2 py-0.5 text-[10px] font-bold text-[#0B5D47]">
                                      Tekrarlanan ({cand.occurrences_count ?? 2} kez)
                                    </span>
                                  ) : cand.detection_reason === 'explicit_subscription' ? (
                                    <span className="rounded-full bg-[#F4F1EA] px-2 py-0.5 text-[10px] font-bold text-[#141413]">
                                      Abonelik Makbuzu
                                    </span>
                                  ) : (
                                    confidenceBadge(cand.confidence)
                                  )}
                                  {cand.price_hike && (
                                    <span className="tabular-nums rounded-full bg-[#FDF0ED] px-2 py-0.5 text-[10px] font-extrabold text-[#D94832] ring-1 ring-[#F6CFC8]">
                                      Zam Tespit Edildi:{' '}
                                      {formatCurrency(
                                        cand.price_hike.previous_amount,
                                        cand.price_hike.currency
                                      )}{' '}
                                      →{' '}
                                      {formatCurrency(
                                        cand.price_hike.current_amount,
                                        cand.price_hike.currency
                                      )}{' '}
                                      (+%{cand.price_hike.increase_percent})
                                    </span>
                                  )}
                                  {cand.source_email && (
                                    <span className="inline-flex max-w-[190px] items-center gap-1 truncate rounded-full border border-[#E7E3DA] bg-[#FAF8F4] px-2 py-0.5 text-[10px] font-semibold text-[#64625D]">
                                      <Mail className="h-2.5 w-2.5 shrink-0 text-[#0B5D47]" />
                                      <span className="truncate">{cand.source_email}</span>
                                    </span>
                                  )}
                                </div>
                                {cand.from_address || cand.source_subject ? (
                                  <p
                                    title={[cand.from_address, cand.source_subject].filter(Boolean).join(' • ')}
                                    className="mt-0.5 break-words text-[11px] leading-snug text-[#64625D] sm:truncate"
                                  >
                                    {cand.from_address ? (
                                      <span className="font-medium text-[#141413]">
                                        {cand.from_address}
                                      </span>
                                    ) : null}
                                    {cand.from_address && cand.source_subject ? ' • ' : null}
                                    {cand.source_subject ? <span>{cand.source_subject}</span> : null}
                                    {cand.intent === 'FREE_TRIAL' || cand.status === 'trial' ? (
                                      cand.trial_start_date || cand.detected_date ? (
                                        <span className="tabular-nums">
                                          {' '}
                                          • Başlangıç: {cand.trial_start_date ?? cand.detected_date}
                                        </span>
                                      ) : null
                                    ) : cand.last_paid_date || cand.detected_date ? (
                                      <span className="tabular-nums">
                                        {' '}
                                        • Son ödeme: {cand.last_paid_date ?? cand.detected_date}
                                      </span>
                                    ) : null}
                                  </p>
                                ) : (
                                  <p className="mt-0.5 break-words text-[11px] leading-snug text-[#64625D] sm:truncate">
                                    {cand.category}
                                    {cand.source_excerpt ? ` • “${cand.source_excerpt}”` : ''}
                                    {cand.detected_date ? ` • ${cand.detected_date}` : ''}
                                  </p>
                                )}
                              </div>
                            </label>

                            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={cand.amount}
                                onChange={(e) => {
                                  const val = Number(e.target.value) || 0;
                                  setCandidates((prev) =>
                                    prev.map((item) =>
                                      item._rowId === cand._rowId ? { ...item, amount: val } : item
                                    )
                                  );
                                }}
                                className="tabular-nums min-h-[40px] w-full rounded-lg border border-[#DDD8CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-bold text-[#141413] outline-none focus:border-[#0B5D47] focus:bg-white sm:min-h-0 sm:w-24 sm:px-2 sm:py-1"
                              />
                              <select
                                value={cand.currency}
                                onChange={(e) => {
                                  const cur = e.target.value as Currency;
                                  setCandidates((prev) =>
                                    prev.map((item) =>
                                      item._rowId === cand._rowId ? { ...item, currency: cur } : item
                                    )
                                  );
                                }}
                                className="min-h-[40px] w-full rounded-lg border border-[#DDD8CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-bold text-[#141413] outline-none focus:border-[#0B5D47] focus:bg-white sm:min-h-0 sm:w-auto sm:px-2 sm:py-1"
                              >
                                <option value="TRY">TRY</option>
                                <option value="USD">USD</option>
                                <option value="EUR">EUR</option>
                              </select>
                              <input
                                type="date"
                                value={cand.suggested_next_renewal_date}
                                onChange={(e) => {
                                  const dt = e.target.value;
                                  setCandidates((prev) =>
                                    prev.map((item) =>
                                      item._rowId === cand._rowId
                                        ? {
                                            ...item,
                                            suggested_next_renewal_date: dt,
                                            ...(item.intent === 'FREE_TRIAL' ||
                                            item.status === 'trial'
                                              ? { trial_end_date: dt }
                                              : {}),
                                          }
                                        : item
                                    )
                                  );
                                }}
                                className="tabular-nums min-h-[40px] w-full rounded-lg border border-[#DDD8CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-semibold text-[#141413] outline-none focus:border-[#0B5D47] focus:bg-white sm:min-h-0 sm:w-auto sm:px-2 sm:py-1"
                              />
                              <select
                                value={cand.payment_label}
                                onChange={(e) => {
                                  const lbl = e.target.value;
                                  setCandidates((prev) =>
                                    prev.map((item) =>
                                      item._rowId === cand._rowId
                                        ? { ...item, payment_label: lbl }
                                        : item
                                    )
                                  );
                                }}
                                className="min-h-[40px] w-full rounded-lg border border-[#DDD8CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-semibold text-[#141413] outline-none focus:border-[#0B5D47] focus:bg-white sm:min-h-0 sm:w-auto sm:px-2 sm:py-1"
                              >
                                {presets.map((p) => (
                                  <option key={p} value={p}>
                                    {p}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Custom Manual Entry */}
          {activeTab === 'manual' && (
            <form
              id="manual-add-form"
              onSubmit={handleManualSubmit}
              className="space-y-4 rounded-2xl border border-[#E7E3DA] bg-white p-5 shadow-card"
            >
              <div className="grid gap-3.5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-[#64625D]">
                    Servis / Abonelik Adı *
                  </label>
                  <input
                    type="text"
                    required
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder="Örn. Spor Salonu, Site Aidatı, Yerel Hosting"
                    className="w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] placeholder:text-[#96928A] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#64625D]">
                    Kategori
                  </label>
                  <select
                    value={manualCategory}
                    onChange={(e) => setManualCategory(e.target.value)}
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
                    Döngü
                  </label>
                  <select
                    value={manualCycle}
                    onChange={(e) => {
                      const next = e.target.value as BillingCycle;
                      setManualCycle(next);
                      if (next === 'trial') setManualStatus('trial');
                      else if (manualStatus === 'trial') setManualStatus('active');
                    }}
                    className="w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
                  >
                    <option value="monthly">Aylık</option>
                    <option value="yearly">Yıllık</option>
                    <option value="trial">Ücretsiz Deneme</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#64625D]">
                    {manualCycle === 'trial' ? 'Deneme Sonrası Tutar' : 'Tutar'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={manualAmount}
                    onChange={(e) => setManualAmount(e.target.value)}
                    className="tabular-nums w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#64625D]">
                    Para Birimi
                  </label>
                  <select
                    value={manualCurrency}
                    onChange={(e) => setManualCurrency(e.target.value as Currency)}
                    className="w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
                  >
                    <option value="TRY">TRY (₺)</option>
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#64625D]">
                    {manualCycle === 'trial' ? 'Deneme Bitiş Tarihi' : 'Sonraki Yenileme Tarihi'}
                  </label>
                  <input
                    type="date"
                    required
                    value={manualDate}
                    onChange={(e) => setManualDate(e.target.value)}
                    className="tabular-nums w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#64625D]">
                    Durum
                  </label>
                  <select
                    value={manualStatus}
                    onChange={(e) => setManualStatus(e.target.value as SubscriptionStatus)}
                    className="w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
                  >
                    <option value="active">Aktif</option>
                    <option value="trial">Deneme</option>
                    <option value="paused">Duraklatıldı</option>
                    <option value="cancelled">İptal Edildi</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <SharedPlanControl
                    sharedCount={manualSharedCount}
                    onChange={setManualSharedCount}
                    totalAmount={Number(manualAmount) || 0}
                    currency={manualCurrency}
                    billingCycle={manualCycle}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-[#64625D]">
                    Ödeme Kanalı / Kart Etiketi (Kart numarası girilmez)
                  </label>
                  <div className="scrollbar-none mb-2 flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
                    {presets.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setManualPaymentLabel(preset)}
                        className={`min-h-[36px] shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition sm:min-h-0 ${
                          manualPaymentLabel === preset
                            ? 'bg-[#0B5D47] text-white'
                            : 'bg-[#F4F1EA] text-[#64625D] hover:bg-[#EBE7DF]'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    required
                    value={manualPaymentLabel}
                    onChange={(e) => setManualPaymentLabel(e.target.value)}
                    placeholder="Örn. Sanal Kart, Şirket Kartı, App Store"
                    className="w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] placeholder:text-[#96928A] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-[#64625D]">
                    İptal / Yönetim Sayfası URL
                  </label>
                  <input
                    type="url"
                    value={manualCancelUrl}
                    onChange={(e) => setManualCancelUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] placeholder:text-[#96928A] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-[#64625D]">
                    Notlar
                  </label>
                  <textarea
                    rows={2}
                    value={manualNotes}
                    onChange={(e) => setManualNotes(e.target.value)}
                    placeholder="İsteğe bağlı not..."
                    className="w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] placeholder:text-[#96928A] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-[#CBE0D8] bg-[#EAF3F0]/60 px-3 py-2 text-[11px] font-medium text-[#0B5D47]">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#0B5D47]" />
                <span>Güvenlik kuralı: Kredi kartı numarası, CVV veya banka şifresi saklanmaz.</span>
              </div>
            </form>
          )}
          </div>
        )}

        {/* Sticky Footer */}
        <div className="flex shrink-0 flex-col gap-2.5 border-t border-[#F0ECE4] bg-white px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 sm:px-6 sm:py-4">
          {activeTab === 'quick' &&
            (quickStep === 1 ? (
              <>
                <div className="text-xs text-[#64625D]">
                  <span className="tabular-nums font-extrabold text-[#141413]">
                    {selectedEntries.length}
                  </span>{' '}
                  servis seçildi
                </div>
                <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] rounded-xl border border-[#DDD8CE] bg-white px-4 py-2 text-xs font-semibold text-[#64625D] transition hover:bg-[#FAF8F4] sm:min-h-0"
                  >
                    Vazgeç
                  </button>
                  <button
                    type="button"
                    disabled={selectedEntries.length === 0}
                    onClick={() => setQuickStep(2)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#0B5D47] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#084736] disabled:opacity-45 sm:min-h-0 sm:px-5"
                  >
                    Planları Seç <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2 sm:contents">
                  <button
                    type="button"
                    onClick={() => setQuickStep(1)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DDD8CE] bg-white px-3.5 py-2 text-xs font-bold text-[#141413] transition hover:bg-[#FAF8F4] sm:min-h-0"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Servislere Dön
                  </button>

                  <div className="text-xs text-[#64625D]">
                    Tahmini aylık:{' '}
                    <strong className="tabular-nums text-[#0B5D47]">
                      {formatTry(selectedMonthlyEstimateTry)}
                    </strong>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={submitting || selectedEntries.length === 0}
                  onClick={handleBulkSave}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#0B5D47] px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#084736] disabled:opacity-50 sm:min-h-0 sm:w-auto"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {submitting ? 'Ekleniyor...' : `${selectedEntries.length} Aboneliği Ekle`}
                </button>
              </>
            ))}

          {activeTab === 'smart_import' && (
            <>
              <div className="text-xs text-[#64625D]">
                <span className="tabular-nums font-extrabold text-[#141413]">
                  {checkedCandidates.length}
                </span>{' '}
                aday eklenmeye hazır
              </div>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] rounded-xl border border-[#DDD8CE] bg-white px-4 py-2 text-xs font-semibold text-[#64625D] transition hover:bg-[#FAF8F4] sm:min-h-0"
                >
                  Kapat
                </button>
                <button
                  type="button"
                  disabled={submitting || checkedCandidates.length === 0}
                  onClick={handleConfirmImport}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#0B5D47] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#084736] disabled:opacity-50 sm:min-h-0 sm:px-5"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {submitting ? 'Kaydediliyor...' : `Onayla ve Ekle (${checkedCandidates.length})`}
                </button>
              </div>
            </>
          )}

          {activeTab === 'manual' && (
            <>
              <span className="hidden text-xs text-[#64625D] sm:inline">
                Özel abonelikler ve yerel ödemeler için
              </span>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] rounded-xl border border-[#DDD8CE] bg-white px-4 py-2 text-xs font-semibold text-[#64625D] transition hover:bg-[#FAF8F4] sm:min-h-0"
                >
                  Vazgeç
                </button>
                <button
                  type="submit"
                  form="manual-add-form"
                  disabled={submitting}
                  className="min-h-[44px] rounded-xl bg-[#0B5D47] px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#084736] disabled:opacity-60 sm:min-h-0"
                >
                  {submitting ? 'Kaydediliyor...' : 'Aboneliği Kaydet'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
