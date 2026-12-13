import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Building2,
  CheckCircle2,
  Database,
  Download,
  LogOut,
  Mail,
  MessageSquarePlus,
  RefreshCw,
  ShieldCheck,
  Star,
  Upload,
} from 'lucide-react';
import type {
  AdTierMode,
  Currency,
  FeedbackItem,
  NotificationPreferences,
} from '@loopay/shared';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ConnectedGmailAccountsPanel } from '../components/ConnectedGmailAccountsPanel';
import {
  GMAIL_CONSENT_CHECKBOX_HINT,
  GMAIL_PERMISSION_MISSING_MESSAGE,
} from '../lib/gmailErrors';

export function SettingsPage({
  onRefresh,
  onNotificationsChanged,
  lastGmailSyncAt = null,
  syncingGmail = false,
  onManualSync,
  onOpenGmailScan,
}: {
  onRefresh: () => Promise<void>;
  onNotificationsChanged?: () => Promise<void> | void;
  lastGmailSyncAt?: string | null;
  syncingGmail?: boolean;
  onManualSync?: () => Promise<void> | void;
  onOpenGmailScan?: () => void;
}) {
  const {
    api,
    user,
    activeWorkspace,
    googleConfigured,
    gmailScopeMissing,
    startGoogleLogin,
    updateActiveWorkspace,
    logout,
  } = useAuth();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [wsName, setWsName] = useState(activeWorkspace?.name ?? '');
  const [defaultCurrency, setDefaultCurrency] = useState<Currency>(
    activeWorkspace?.default_currency ?? 'TRY'
  );
  const [adTierMode, setAdTierMode] = useState<AdTierMode>(
    activeWorkspace?.ad_tier_mode ?? 'standard'
  );
  const [adsEnabled, setAdsEnabled] = useState<boolean>(activeWorkspace?.ads_enabled ?? true);

  // Beta feedback state
  const [fbCategory, setFbCategory] = useState<'feature' | 'bug' | 'ux' | 'pricing' | 'other'>(
    'feature'
  );
  const [fbRating, setFbRating] = useState(5);
  const [fbMessage, setFbMessage] = useState('');
  const [fbList, setFbList] = useState<FeedbackItem[]>([]);
  const [fbBusy, setFbBusy] = useState(false);

  // Notification preferences
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>({
    trial_alerts_enabled: true,
    price_hike_alerts_enabled: true,
    virtual_card_alerts_enabled: true,
    weekly_summary_enabled: true,
  });

  useEffect(() => {
    if (activeWorkspace) {
      setWsName(activeWorkspace.name);
      setDefaultCurrency(activeWorkspace.default_currency);
      setAdTierMode(activeWorkspace.ad_tier_mode);
      setAdsEnabled(activeWorkspace.ads_enabled);
    }
  }, [activeWorkspace]);

  useEffect(() => {
    api.listFeedback().then(setFbList).catch(() => {});
    api.getNotificationPreferences().then(setNotifPrefs).catch(() => {});
  }, [api]);

  const handleSaveWorkspace = async () => {
    if (!activeWorkspace) return;
    try {
      await updateActiveWorkspace({
        name: wsName.trim() || activeWorkspace.name,
        ad_tier_mode: adTierMode,
        ads_enabled: adsEnabled,
      });
      showToast('Çalışma alanı ayarları kaydedildi.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Kaydedilemedi.', 'error');
    }
  };

  const handleCurrencyChange = async (nextCurrency: Currency) => {
    setDefaultCurrency(nextCurrency);
    try {
      await updateActiveWorkspace({ default_currency: nextCurrency });
      showToast(`Varsayılan para birimi ${nextCurrency} olarak güncellendi.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Para birimi güncellenemedi.', 'error');
    }
  };

  const formattedLastSync = lastGmailSyncAt
    ? new Date(lastGmailSyncAt).toLocaleString('tr-TR', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : 'Henüz taranmadı';

  const handleToggleNotificationPref = async (
    field: keyof NotificationPreferences,
    value: boolean
  ) => {
    const previous = notifPrefs;
    setNotifPrefs((prev) => ({ ...prev, [field]: value }));
    try {
      const updated = await api.updateNotificationPreferences({ [field]: value });
      setNotifPrefs(updated);
      showToast('Bildirim tercihi güncellendi.');
      await onNotificationsChanged?.();
    } catch (err) {
      setNotifPrefs(previous);
      showToast(err instanceof Error ? err.message : 'Güncellenemedi.', 'error');
    }
  };

  const handleExport = async (format: 'json' | 'csv') => {
    if (!activeWorkspace) return;
    try {
      const content = await api.exportSubscriptions(activeWorkspace.id, format);
      const blob = new Blob([content], {
        type: format === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `loopay-${activeWorkspace.type}-yedek.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`${format.toUpperCase()} yedek indirildi.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Dışa aktarma başarısız.', 'error');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeWorkspace) return;
    try {
      const text = await file.text();
      if (file.name.toLowerCase().endsWith('.csv')) {
        const res = await api.importSubscriptions(activeWorkspace.id, { csv_content: text });
        showToast(`${res.imported_count} abonelik içe aktarıldı.`);
      } else {
        const parsed = JSON.parse(text);
        const list = Array.isArray(parsed) ? parsed : parsed.subscriptions;
        const res = await api.importSubscriptions(activeWorkspace.id, { subscriptions: list });
        showToast(`${res.imported_count} abonelik içe aktarıldı.`);
      }
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Dosya içe aktarılamadı.', 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !fbMessage.trim()) return;
    setFbBusy(true);
    try {
      const item = await api.submitFeedback({
        workspace_type: activeWorkspace.type,
        category: fbCategory,
        rating: fbRating,
        message: fbMessage.trim(),
        platform: 'web',
      });
      setFbList((prev) => [item, ...prev]);
      setFbMessage('');
      showToast('Geri bildiriminiz için teşekkürler!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gönderilemedi.', 'error');
    } finally {
      setFbBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#141413]">
          Ayarlar, Gizlilik & Veri Yedekleme
        </h1>
        <p className="mt-0.5 text-xs text-[#64625D]">
          Çalışma alanı deneyiminizi, reklam tercihlerinizi ve veri yedeklerinizi yönetin.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Gmail & Sync Status */}
        <div className="rounded-2xl border border-[#E7E3DA] bg-white p-4 shadow-card sm:p-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#CBE0D8] bg-[#EAF3F0] text-[#0B5D47]">
                <Mail className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold tracking-tight text-[#141413]">
                  Gmail &amp; Senkronizasyon Durumu
                </h2>
                <p className="text-xs text-[#64625D]">
                  Otomatik fatura tarama ve varsayılan para birimi
                </p>
              </div>
            </div>

            {user?.gmail_connected ? (
              <span className="shrink-0 rounded-full border border-[#CBE0D8] bg-[#EAF3F0] px-2.5 py-0.5 text-[11px] font-bold text-[#0B5D47]">
                Bağlı
              </span>
            ) : (
              <span className="shrink-0 rounded-full bg-[#F4F1EA] px-2.5 py-0.5 text-[11px] font-bold text-[#64625D]">
                Bağlı değil
              </span>
            )}
          </div>

          <div className="space-y-3 rounded-xl border border-[#F0ECE4] bg-[#FAF8F4] p-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="shrink-0 text-[#64625D]">Bağlı Hesap</span>
              <span className="min-w-0 truncate font-semibold text-[#141413]">
                {user?.gmail_connected ? user.email : 'Demo modunda bağlı değil'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="shrink-0 text-[#64625D]">Son Senkronizasyon</span>
              <span className="tabular-nums min-w-0 truncate font-semibold text-[#141413]">
                {formattedLastSync}
              </span>
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 sm:items-end">
            <div>
              <label
                htmlFor="settings-default-currency"
                className="mb-1 block text-xs font-semibold text-[#64625D]"
              >
                Varsayılan Para Birimi
              </label>
              <select
                id="settings-default-currency"
                value={defaultCurrency}
                onChange={(e) => void handleCurrencyChange(e.target.value as Currency)}
                className="min-h-[40px] w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-xs font-bold text-[#141413] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15 sm:min-h-0"
              >
                <option value="TRY">TRY (₺ Türk Lirası)</option>
                <option value="USD">USD ($ Amerikan Doları)</option>
                <option value="EUR">EUR (€ Euro)</option>
              </select>
            </div>

            <button
              type="button"
              disabled={syncingGmail}
              onClick={() => {
                if (user?.gmail_connected && onManualSync) {
                  void onManualSync();
                } else {
                  onOpenGmailScan?.();
                }
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B5D47] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#084736] disabled:opacity-60 sm:min-h-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingGmail ? 'animate-spin' : ''}`} />
              {syncingGmail ? 'Taranıyor...' : 'Şimdi Tara'}
            </button>
          </div>

          {gmailScopeMissing && (
            <div className="mt-4 space-y-2 rounded-xl border border-[#F0C7BE] bg-[#FDF4F2] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-extrabold text-[#B93824]">
                    {gmailScopeMissing ? 'Gmail okuma izni eksik' : 'Gmail bağlantısı eksik'}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-[#7F2A1D]">
                    {GMAIL_PERMISSION_MISSING_MESSAGE}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!googleConfigured}
                  onClick={() => startGoogleLogin({ openImport: true })}
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-[#0B5D47] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#084736] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Gmail&apos;i Yeniden Bağla
                </button>
              </div>
              <p className="text-[11px] font-medium text-[#7F2A1D]">
                {GMAIL_CONSENT_CHECKBOX_HINT}
              </p>
            </div>
          )}

          <div className="mt-4">
            <ConnectedGmailAccountsPanel
              openImportOnLink={false}
              onAccountDisconnected={onRefresh}
            />
          </div>
        </div>

        {/* Privacy & Trust Guarantee */}
        <div className="rounded-2xl border border-[#E7E3DA] bg-white p-4 shadow-card sm:p-5">
          <div className="mb-3 flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#CBE0D8] bg-[#EAF3F0] text-[#0B5D47]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight text-[#141413]">
                Gizlilik & Güvenlik Garantisi
              </h2>
              <p className="text-xs text-[#64625D]">Verileriniz tamamen sizin kontrolünüzde.</p>
            </div>
          </div>
          <ul className="space-y-2 text-xs text-[#64625D]">
            {[
              'Kredi/banka kartı numarası, CVV veya son kullanma tarihi kesinlikle saklanmaz.',
              'Banka hesabı şifreleri veya otomatik açık bankacılık yetkisi istenmez.',
              'Yalnızca okunabilir kart etiketi (ör. Sanal Kart, Şirket Kartı) kaydedilir.',
              'İstediğiniz anda JSON veya CSV olarak tam yedeğinizi alabilirsiniz.',
            ].map((line) => (
              <li key={line} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0B5D47]" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Workspace & Ad Tier Mode */}
        <div className="rounded-2xl border border-[#E7E3DA] bg-white p-4 shadow-card sm:p-5">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#CBE0D8] bg-[#EAF3F0] text-[#0B5D47]">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight text-[#141413]">
                Çalışma Alanı & Reklam Modu ({activeWorkspace?.type === 'business' ? 'Kurumsal' : 'Şahsi'})
              </h2>
              <p className="text-xs text-[#64625D]">
                Kurumsal modda reklamlar varsayılan olarak kapalıdır.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#64625D]">
                Çalışma Alanı Adı
              </label>
              <input
                type="text"
                value={wsName}
                onChange={(e) => setWsName(e.target.value)}
                className="w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#64625D]">
                Reklam Görünüm Seviyesi
              </label>
              <select
                value={adTierMode}
                onChange={(e) => {
                  const next = e.target.value as AdTierMode;
                  setAdTierMode(next);
                  setAdsEnabled(next !== 'none');
                }}
                className="w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
              >
                <option value="standard">Standart (Ücretsiz Şahsi Destekli)</option>
                <option value="minimal">Minimal (Tek Satır Partner Bilgisi)</option>
                <option value="none">Kapalı (Tamamen Reklamsız / Kurumsal)</option>
              </select>
            </div>

            <button
              type="button"
              onClick={handleSaveWorkspace}
              className="min-h-[44px] w-full rounded-xl bg-[#0B5D47] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#084736] sm:min-h-0 sm:w-auto"
            >
              Çalışma Alanını Güncelle
            </button>
          </div>
        </div>

        {/* Data Backup & Restore */}
        <div className="rounded-2xl border border-[#E7E3DA] bg-white p-4 shadow-card sm:p-5">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#CBE0D8] bg-[#EAF3F0] text-[#0B5D47]">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight text-[#141413]">
                Veri Yedekleme & Geri Yükleme
              </h2>
              <p className="text-xs text-[#64625D]">
                Aktif çalışma alanındaki tüm abonelikleri JSON veya CSV olarak dışa/içe aktarın.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleExport('json')}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#0B5D47] px-2.5 py-2.5 text-xs font-bold text-white transition hover:bg-[#084736] sm:min-h-0 sm:gap-2"
              >
                <Download className="h-4 w-4 shrink-0" /> JSON Yedek İndir
              </button>
              <button
                type="button"
                onClick={() => handleExport('csv')}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#CBE0D8] bg-[#EAF3F0] px-2.5 py-2.5 text-xs font-bold text-[#0B5D47] transition hover:bg-[#DCECE6] sm:min-h-0 sm:gap-2"
              >
                <Download className="h-4 w-4 shrink-0" /> CSV İndir
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.csv"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#DDD8CE] bg-white px-3 py-2.5 text-xs font-bold text-[#141413] transition hover:bg-[#FAF8F4] sm:min-h-0"
            >
              <Upload className="h-4 w-4 shrink-0 text-[#0B5D47]" /> Yedek Dosyasından İçe Aktar (JSON / CSV)
            </button>
          </div>
        </div>

        {/* Notification Preferences */}
        <div className="rounded-2xl border border-[#E7E3DA] bg-white p-4 shadow-card sm:p-5">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F4F1EA] text-[#141413]">
              <Bell className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight text-[#141413]">
                Bildirim Tercihleri
              </h2>
              <p className="text-xs text-[#64625D]">
                Deneme bitişi, fiyat artışı, sanal kart ve haftalık özet uyarıları
              </p>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            {[
              {
                key: 'trial_alerts_enabled' as const,
                title: 'Deneme uyarıları',
                desc: 'Ücretsiz deneme bitimine 2 gün kala erken uyarı göster',
                checked: notifPrefs.trial_alerts_enabled,
              },
              {
                key: 'weekly_summary_enabled' as const,
                title: 'Haftalık özet',
                desc: 'Önümüzdeki 7 günün toplam yenileme tutarını tek özette bildir',
                checked: notifPrefs.weekly_summary_enabled,
              },
              {
                key: 'price_hike_alerts_enabled' as const,
                title: 'Zam bildirimleri',
                desc: 'Aktif aboneliklerde tespit edilen fiyat artışlarını bildir',
                checked: notifPrefs.price_hike_alerts_enabled,
              },
              {
                key: 'virtual_card_alerts_enabled' as const,
                title: 'Sanal kart hatırlatması',
                desc: 'Sanal Kart etiketli abonelikler için 3 gün önceden limit uyarısı',
                checked: notifPrefs.virtual_card_alerts_enabled,
              },
            ].map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#F0ECE4] bg-[#FAF8F4]/70 p-3 transition hover:bg-[#FAF8F4]"
              >
                <div className="min-w-0">
                  <p className="font-bold text-[#141413]">{item.title}</p>
                  <p className="text-[11px] text-[#64625D]">{item.desc}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={item.checked}
                  aria-label={item.title}
                  onClick={() => void handleToggleNotificationPref(item.key, !item.checked)}
                  className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                    item.checked ? 'bg-[#0B5D47]' : 'bg-[#CFC9BE]'
                  }`}
                >
                  <span
                    className={`h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                      item.checked ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* First 100 Beta Users Feedback */}
        <div className="rounded-2xl border border-[#E7E3DA] bg-white p-4 shadow-card sm:p-5">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#CBE0D8] bg-[#EAF3F0] text-[#0B5D47]">
              <MessageSquarePlus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight text-[#141413]">
                İlk 100 Beta Kullanıcısı Geri Bildirimi
              </h2>
              <p className="text-xs text-[#64625D]">
                Ürün yol haritamızı şekillendirmemize yardımcı olun.
              </p>
            </div>
          </div>

          <form onSubmit={handleFeedbackSubmit} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <select
                value={fbCategory}
                onChange={(e) => setFbCategory(e.target.value as typeof fbCategory)}
                className="rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-[#141413] outline-none focus:border-[#0B5D47] focus:bg-white"
              >
                <option value="feature">Özellik İsteği</option>
                <option value="ux">Tasarım & Kullanım</option>
                <option value="bug">Hata Bildirimi</option>
                <option value="pricing">Fiyatlandırma</option>
                <option value="other">Diğer</option>
              </select>

              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setFbRating(star)}
                    className="p-0.5"
                  >
                    <Star
                      className={`h-4 w-4 ${
                        star <= fbRating
                          ? 'fill-[#C89B3C] text-[#C89B3C]'
                          : 'text-[#DDD8CE]'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            <textarea
              rows={3}
              required
              value={fbMessage}
              onChange={(e) => setFbMessage(e.target.value)}
              placeholder="Loopay'de en sevdiğiniz veya eklenmesini istediğiniz özellik nedir?"
              className="w-full rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3 py-2 text-xs text-[#141413] placeholder:text-[#96928A] outline-none transition focus:border-[#0B5D47] focus:bg-white focus:ring-2 focus:ring-[#0B5D47]/15"
            />

            <button
              type="submit"
              disabled={fbBusy}
              className="min-h-[44px] w-full rounded-xl bg-[#0B5D47] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#084736] disabled:opacity-60 sm:min-h-0 sm:w-auto"
            >
              {fbBusy ? 'Gönderiliyor...' : 'Geri Bildirimi Gönder'}
            </button>
          </form>

          {fbList.length > 0 && (
            <div className="mt-4 space-y-2 border-t border-[#F0ECE4] pt-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#96928A]">
                Gönderdikleriniz ({fbList.length})
              </p>
              <div className="max-h-32 space-y-1.5 overflow-y-auto">
                {fbList.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[#F0ECE4] bg-[#FAF8F4] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between text-[11px] text-[#96928A]">
                      <span>{item.workspace_type === 'business' ? 'Kurumsal' : 'Şahsi'}</span>
                      <span className="tabular-nums font-bold text-[#C89B3C]">
                        ★ {item.rating}/5
                      </span>
                    </div>
                    <p className="mt-0.5 text-[#141413]">{item.message}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Account / Logout Card (< 768px) */}
      <div className="rounded-2xl border border-[#E7E3DA] bg-white p-4 shadow-card md:hidden">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[#141413]">
              {user?.full_name ?? 'Hesap'}
            </p>
            <p className="truncate text-xs text-[#64625D]">{user?.email}</p>
          </div>
          {user?.gmail_connected && (
            <span className="shrink-0 rounded-full bg-[#EAF3F0] px-2 py-0.5 text-[10px] font-bold text-[#0B5D47]">
              Gmail Bağlı
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={logout}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#F6CFC8] bg-[#FDF0ED] px-4 py-2 text-xs font-bold text-[#D94832] transition hover:bg-[#FCE3DD]"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          Çıkış Yap
        </button>
      </div>
    </div>
  );
}
