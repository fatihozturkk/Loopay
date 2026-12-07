import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  BellRing,
  Building2,
  Check,
  Download,
  Eye,
  KeyRound,
  Layers,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { FxRates } from '@loopay/shared';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { LoopayLogo } from '../components/LoopayLogo';
import { ServiceLogo } from '../components/ServiceLogo';

interface PreviewLoopNode {
  id: string;
  name: string;
  shortName: string;
  price: string;
  billingDay: number;
  daysLeftLabel: string;
  logoSlug: string;
  domain: string;
  brandColor: string;
  hikePercent?: number;
}

const PREVIEW_NODES: PreviewLoopNode[] = [
  {
    id: 'google-one',
    name: 'Google One / Gemini',
    shortName: 'Google One',
    price: '₺219,99',
    billingDay: 5,
    daysLeftLabel: '3 gün kaldı',
    logoSlug: 'google',
    domain: 'one.google.com',
    brandColor: '#4285F4',
    hikePercent: 36,
  },
  {
    id: 'kick',
    name: 'Kick',
    shortName: 'Kick',
    price: '$5,99',
    billingDay: 12,
    daysLeftLabel: '10 gün kaldı',
    logoSlug: 'kick',
    domain: 'kick.com',
    brandColor: '#53FC18',
  },
  {
    id: 'spotify',
    name: 'Spotify',
    shortName: 'Spotify',
    price: '₺59,99',
    billingDay: 19,
    daysLeftLabel: '17 gün kaldı',
    logoSlug: 'spotify',
    domain: 'spotify.com',
    brandColor: '#1DB954',
  },
  {
    id: 'netflix',
    name: 'Netflix',
    shortName: 'Netflix',
    price: '₺189,99',
    billingDay: 26,
    daysLeftLabel: '24 gün kaldı',
    logoSlug: 'netflix',
    domain: 'netflix.com',
    brandColor: '#E50914',
  },
];

const SUPPORTED_SERVICES = [
  'Netflix',
  'Spotify',
  'ChatGPT',
  'Claude',
  'YouTube Premium',
  'Canva',
  'iCloud+',
  'AWS',
  'Figma',
  'Notion',
  'Disney+',
  'Adobe',
  'GitHub',
  'Slack',
  'Google Workspace',
];

const SHOWCASE_HIKES = [
  {
    id: 'netflix',
    name: 'Netflix Ultra HD',
    category: 'Yayın & Medya',
    oldPrice: '₺189,99',
    newPrice: '₺229,99',
    percent: 21,
    annualImpact: '+₺480,00 / yıl',
    logoSlug: 'netflix',
    domain: 'netflix.com',
    brandColor: '#E50914',
  },
  {
    id: 'google-one',
    name: 'Google One / Gemini',
    category: 'Depolama & AI',
    oldPrice: '₺161,99',
    newPrice: '₺219,99',
    percent: 36,
    annualImpact: '+₺696,00 / yıl',
    logoSlug: 'google',
    domain: 'one.google.com',
    brandColor: '#4285F4',
  },
  {
    id: 'spotify',
    name: 'Spotify Bireysel',
    category: 'Müzik',
    oldPrice: '₺39,99',
    newPrice: '₺59,99',
    percent: 50,
    annualImpact: '+₺240,00 / yıl',
    logoSlug: 'spotify',
    domain: 'spotify.com',
    brandColor: '#1DB954',
  },
];

const GMAIL_SCANNED_ITEMS = [
  {
    id: 'g-google-one',
    name: 'Google One / Gemini',
    sender: 'googleplay-noreply@google.com',
    badge: 'Tekrarlanan (4 kez)',
    hikePercent: 36,
    price: '₺219,99 / ay',
    logoSlug: 'google',
    domain: 'one.google.com',
    brandColor: '#4285F4',
  },
  {
    id: 'g-kick',
    name: 'Kick',
    sender: 'payments-noreply@google.com',
    badge: 'Abonelik Makbuzu',
    price: '$5,99 / ay',
    logoSlug: 'kick',
    domain: 'kick.com',
    brandColor: '#53FC18',
  },
  {
    id: 'g-spotify',
    name: 'Spotify',
    sender: 'no-reply@spotify.com',
    badge: 'Tekrarlanan (6 kez)',
    price: '₺59,99 / ay',
    logoSlug: 'spotify',
    domain: 'spotify.com',
    brandColor: '#1DB954',
  },
];

const RING_RADIUS = 104;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function previewNodePosition(day: number) {
  const angle = (day / 30) * 2 * Math.PI - Math.PI / 2;
  const pctRadius = (RING_RADIUS / 280) * 100;
  return {
    left: `${50 + pctRadius * Math.cos(angle)}%`,
    top: `${50 + pctRadius * Math.sin(angle)}%`,
  };
}

function Reveal({
  children,
  delayMs = 0,
  className = '',
}: {
  children: ReactNode;
  delayMs?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(() => {
    if (typeof window === 'undefined') return true;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (visible) return;
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible]);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delayMs}ms` }}
      className={`transition-all duration-500 ease-out motion-reduce:transform-none motion-reduce:opacity-100 motion-reduce:transition-none ${
        visible ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0'
      } ${className}`}
    >
      {children}
    </div>
  );
}

type LegalModalType = 'privacy' | 'terms' | 'contact' | null;
type ShowcaseTab = 'hikes' | 'gmail' | 'workspaces';

const LEGAL_MODAL_CONTENT: Record<
  Exclude<LegalModalType, null>,
  { title: string; subtitle: string; paragraphs: string[] }
> = {
  privacy: {
    title: 'Gizlilik Politikası',
    subtitle: 'Veri işleme ilkelerimiz ve Google API kullanımı',
    paragraphs: [
      'Loopay, yalnızca abonelik ve tekrarlayan ödeme makbuzlarını tespit etmek amacıyla salt okunur Gmail izni (gmail.readonly) kullanır. E-posta içerikleriniz sunucularımızda arşivlenmez, üçüncü taraflarla paylaşılmaz veya reklam hedeflemesi için kullanılmaz.',
      'Kredi kartı numarası, CVV, son kullanma tarihi veya internet bankacılığı şifresi kesinlikle talep edilmez ve saklanmaz. Yalnızca kullanıcının tanımladığı okunabilir kart etiketleri (örn. Sanal Kart) tutulur.',
      'Hesabınızdaki tüm abonelik verilerini dilediğiniz zaman CSV veya JSON formatında dışa aktarabilir ya da silebilirsiniz.',
    ],
  },
  terms: {
    title: 'Kullanım Koşulları',
    subtitle: 'Loopay Beta kullanım esasları',
    paragraphs: [
      'Loopay, bireysel ve kurumsal abonelik giderlerini takip etmeye yardımcı olan bir finansal görünürlük aracıdır. Banka veya ödeme kuruluşu yerine geçmez.',
      'Zam Dedektörü ve canlı kur hesaplamaları bilgilendirme amaçlıdır; kesin fatura tutarları ilgili servis sağlayıcının kesintisine göre esas alınmalıdır.',
      'Beta süreci boyunca yeni özellikler eklenebilir; temel gizlilik taahhütlerimiz (kart bilgisi saklamama ve salt okunur erişim) değişmez.',
    ],
  },
  contact: {
    title: 'İletişim',
    subtitle: 'Destek, geri bildirim ve kurumsal talepler',
    paragraphs: [
      'Ürünle ilgili soru, hata bildirimi veya kurumsal ekip kullanımı talepleriniz için doğrudan ekibimize ulaşabilirsiniz.',
      'E-posta: destek@loopay.app',
      'Oturum açtıktan sonra Ayarlar → Geri Bildirim paneli üzerinden de doğrudan ürün ekibine not bırakabilirsiniz.',
    ],
  },
};

export function LandingPage({
  onGoLogin,
  onGoRegister,
}: {
  onGoLogin: () => void;
  onGoRegister: () => void;
}) {
  const { api, loginDemo } = useAuth();
  const { showToast } = useToast();

  const [demoBusy, setDemoBusy] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isLoopPaused, setIsLoopPaused] = useState(false);

  // Interactive Tabbed Showcase state (without duplicate billing ring)
  const [showcaseTab, setShowcaseTab] = useState<ShowcaseTab>('hikes');
  const [showcaseWsMode, setShowcaseWsMode] = useState<'personal' | 'business'>('personal');

  const [fxRates, setFxRates] = useState<FxRates | null>(null);
  const [legalModal, setLegalModal] = useState<LegalModalType>(null);

  useEffect(() => {
    if (isLoopPaused) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % PREVIEW_NODES.length);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [isLoopPaused]);

  useEffect(() => {
    api
      .getFxRates()
      .then(setFxRates)
      .catch(() => {});
  }, [api]);

  const handleDemo = async () => {
    setDemoBusy(true);
    try {
      await loginDemo();
      showToast('Demo oturumu açıldı.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Demo oturumu açılamadı.', 'error');
    } finally {
      setDemoBusy(false);
    }
  };

  const activeNode = PREVIEW_NODES[activeIndex];
  const activeDay = activeNode.billingDay;
  const arcLength = (activeDay / 30) * RING_CIRCUMFERENCE;

  const usdTry = fxRates?.USD ?? 43.5;
  const eurTry = fxRates?.EUR ?? 47.2;
  const formatRate = (val: number) =>
    val.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F7F5F0] text-[#141413]">
      {/* Sticky Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-[#E7E3DA] bg-[#F7F5F0]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <a href="/" className="inline-flex items-center gap-2.5">
              <LoopayLogo size={32} variant="emerald" />
            </a>
            <span className="hidden rounded-full border border-[#CBE0D8] bg-[#EAF3F0] px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-[#0B5D47] sm:inline-flex">
              Beta • Ücretsiz
            </span>
          </div>

          <nav
            aria-label="Sayfa Bölümleri"
            className="hidden items-center gap-7 text-xs font-semibold text-[#64625D] md:flex"
          >
            <a href="#nasil-calisir" className="transition hover:text-[#141413]">
              Nasıl Çalışır?
            </a>
            <a href="#ozellikler" className="transition hover:text-[#141413]">
              Özellikler
            </a>
            <a href="#gizlilik" className="transition hover:text-[#141413]">
              Gizlilik
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onGoLogin}
              className="rounded-xl border border-[#DDD8CE] bg-white px-3.5 py-2 text-xs font-bold text-[#141413] transition hover:bg-[#FAF8F4]"
            >
              Giriş Yap
            </button>
            <button
              type="button"
              onClick={onGoRegister}
              className="rounded-xl bg-[#0B5D47] px-4 py-2 text-xs font-bold text-white shadow-[0_1px_2px_rgba(11,93,71,0.2)] transition hover:bg-[#084736]"
            >
              Ücretsiz Başla
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* 1. Hero Section (Single Occurrence of Interactive Billing Ring) */}
        <section className="mx-auto max-w-6xl px-4 pt-12 pb-14 sm:px-6 lg:pt-16 lg:pb-20">
          <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Left Copy & CTAs */}
            <div className="lg:col-span-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#CBE0D8] bg-[#EAF3F0] px-3 py-1 text-[11px] font-bold text-[#0B5D47]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#0B5D47]" />
                Akıllı Abonelik &amp; Döngü Yönetimi
              </div>

              <h1 className="mt-5 text-4xl font-extrabold leading-[1.08] tracking-tight text-[#141413] sm:text-5xl">
                Abonelik döngünü tek bakışta kontrol et.
              </h1>

              <p className="mt-4 max-w-xl text-base leading-relaxed text-[#64625D] sm:text-lg">
                Gmail faturalarını otomatik tarar, gizli zamları yakalar, yenileme günlerini
                unutturmaz.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onGoRegister}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#0B5D47] px-5 py-3 text-sm font-bold text-white shadow-[0_4px_14px_-4px_rgba(11,93,71,0.45)] transition hover:bg-[#084736]"
                >
                  <span>Ücretsiz Başla</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={demoBusy}
                  onClick={() => void handleDemo()}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#DDD8CE] bg-white px-5 py-3 text-sm font-bold text-[#141413] shadow-[0_1px_3px_rgba(20,20,19,0.04)] transition hover:bg-[#FAF8F4] disabled:opacity-60"
                >
                  {demoBusy ? 'Demo Açılıyor...' : 'Demoyu İncele'}
                </button>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-medium text-[#64625D]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#0B5D47]" />
                  Kart bilgisi saklanmaz
                </span>
                <span className="text-[#CFC9BE]">•</span>
                <span>Salt okunur Gmail</span>
                <span className="text-[#CFC9BE]">•</span>
                <span>Şahsi &amp; Kurumsal mod</span>
              </div>
            </div>

            {/* Right Interactive "Aylık Ödeme Döngüsü" Card */}
            <div className="lg:col-span-6">
              <div
                onMouseLeave={() => setIsLoopPaused(false)}
                className="mx-auto max-w-md rounded-3xl border border-[#E7E3DA] bg-white p-5 shadow-[0_20px_50px_-28px_rgba(20,20,19,0.18)] sm:p-6"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#64625D]">
                    Aylık Ödeme Döngüsü
                  </span>
                  <span className="tabular-nums rounded-full border border-[#CBE0D8] bg-[#EAF3F0] px-2.5 py-0.5 text-[11px] font-bold text-[#0B5D47] transition-all duration-300">
                    Gün {activeDay} / 30
                  </span>
                </div>

                {/* Circular Interactive Billing Ring */}
                <div className="relative mx-auto my-2 h-[248px] w-[248px] sm:h-[268px] sm:w-[268px]">
                  <svg viewBox="0 0 280 280" className="h-full w-full">
                    {Array.from({ length: 30 }).map((_, idx) => {
                      const angle = (idx / 30) * 2 * Math.PI - Math.PI / 2;
                      const inner = idx % 5 === 0 ? 117 : 120;
                      const outer = 124;
                      return (
                        <line
                          key={idx}
                          x1={140 + inner * Math.cos(angle)}
                          y1={140 + inner * Math.sin(angle)}
                          x2={140 + outer * Math.cos(angle)}
                          y2={140 + outer * Math.sin(angle)}
                          stroke={idx < activeDay ? '#0B5D47' : '#DDD8CE'}
                          strokeOpacity={idx < activeDay ? 0.5 : 0.7}
                          strokeWidth={idx % 5 === 0 ? 1.6 : 1}
                          strokeLinecap="round"
                          className="transition-colors duration-500"
                        />
                      );
                    })}

                    <circle
                      cx="140"
                      cy="140"
                      r={RING_RADIUS}
                      fill="none"
                      stroke="#ECE8DF"
                      strokeWidth="9"
                    />

                    <circle
                      cx="140"
                      cy="140"
                      r={RING_RADIUS}
                      fill="none"
                      stroke="#0B5D47"
                      strokeWidth="9"
                      strokeLinecap="round"
                      strokeDasharray={RING_CIRCUMFERENCE}
                      strokeDashoffset={RING_CIRCUMFERENCE - arcLength}
                      transform="rotate(-90 140 140)"
                      style={{ transition: 'stroke-dashoffset 650ms cubic-bezier(0.22, 1, 0.36, 1)' }}
                    />
                  </svg>

                  {/* Center Readout */}
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-10 text-center">
                    <div
                      key={activeNode.id}
                      className="flex flex-col items-center animate-[loopReadoutIn_320ms_ease-out]"
                    >
                      <span className="max-w-[136px] truncate text-[11px] font-semibold text-[#64625D]">
                        {activeNode.name}
                      </span>
                      <span className="tabular-nums mt-0.5 text-xl font-extrabold tracking-tight text-[#141413]">
                        {activeNode.price}
                      </span>
                      <span className="tabular-nums mt-0.5 text-[11px] font-semibold text-[#0B5D47]">
                        {activeNode.daysLeftLabel}
                      </span>
                      {activeNode.hikePercent ? (
                        <span className="tabular-nums mt-1.5 inline-flex items-center gap-1 rounded-full border border-[#F6CFC8] bg-[#FDF0ED] px-2 py-0.5 text-[10px] font-bold text-[#D94832]">
                          <TrendingUp className="h-2.5 w-2.5" />
                          Zam Dedektörü • +%{activeNode.hikePercent}
                        </span>
                      ) : (
                        <span className="tabular-nums mt-1.5 rounded-full bg-[#EAF3F0] px-2.5 py-0.5 text-[10px] font-semibold text-[#0B5D47]">
                          Aylık ₺1.248,50
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Interactive Subscription Nodes */}
                  {PREVIEW_NODES.map((node, idx) => {
                    const pos = previewNodePosition(node.billingDay);
                    const isSelected = idx === activeIndex;
                    return (
                      <button
                        key={node.id}
                        type="button"
                        onMouseEnter={() => {
                          setIsLoopPaused(true);
                          setActiveIndex(idx);
                        }}
                        onFocus={() => {
                          setIsLoopPaused(true);
                          setActiveIndex(idx);
                        }}
                        onClick={() => {
                          setIsLoopPaused(true);
                          setActiveIndex(idx);
                        }}
                        style={{ left: pos.left, top: pos.top }}
                        aria-label={`${node.name} ${node.price}`}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white p-1 ring-1 transition-all duration-300 ease-out ${
                          isSelected
                            ? 'z-20 scale-[1.14] shadow-[0_10px_24px_-6px_rgba(11,93,71,0.35)] ring-2 ring-[#0B5D47]'
                            : 'z-10 opacity-90 shadow-[0_6px_18px_-6px_rgba(20,20,19,0.22)] ring-[#E7E3DA] hover:scale-105 hover:opacity-100 hover:ring-[#0B5D47]/60'
                        }`}
                      >
                        <ServiceLogo
                          name={node.name}
                          logoSlug={node.logoSlug}
                          domain={node.domain}
                          brandColor={node.brandColor}
                          size="sm"
                        />
                        {node.hikePercent && (
                          <span className="animate-hike-pulse tabular-nums absolute -right-1.5 -top-1.5 rounded-full bg-[#D94832] px-1.5 py-0.5 text-[9px] font-extrabold leading-none text-white ring-2 ring-white">
                            +%{node.hikePercent}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Paid / Remaining Summary Strip */}
                <div className="mx-auto mt-1 mb-3 flex w-fit items-center justify-center gap-4 rounded-xl border border-[#F0ECE4] bg-[#FAF8F4] px-4 py-1.5 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#0B5D47]" />
                    <span className="font-medium text-[#64625D]">Ödenen</span>
                    <span className="tabular-nums font-extrabold text-[#141413]">₺479,98</span>
                  </div>
                  <span className="h-3.5 w-px bg-[#E7E3DA]" aria-hidden="true" />
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#D6D1C7]" />
                    <span className="font-medium text-[#64625D]">Kalan</span>
                    <span className="tabular-nums font-extrabold text-[#141413]">₺768,52</span>
                  </div>
                </div>

                {/* Quick Legend Chips */}
                <div className="grid grid-cols-2 gap-1.5 border-t border-[#F0ECE4] pt-3 sm:grid-cols-4">
                  {PREVIEW_NODES.map((node, idx) => {
                    const isSelected = idx === activeIndex;
                    return (
                      <button
                        key={node.id}
                        type="button"
                        onMouseEnter={() => {
                          setIsLoopPaused(true);
                          setActiveIndex(idx);
                        }}
                        onFocus={() => {
                          setIsLoopPaused(true);
                          setActiveIndex(idx);
                        }}
                        onClick={() => {
                          setIsLoopPaused(true);
                          setActiveIndex(idx);
                        }}
                        className={`rounded-xl px-2 py-1.5 text-left transition-all duration-300 ease-out ${
                          isSelected
                            ? 'scale-[1.02] bg-[#EAF3F0] shadow-sm ring-1 ring-[#0B5D47]/35'
                            : 'hover:bg-[#FAF8F4]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-[10px] font-semibold text-[#141413]">
                            {node.shortName}
                          </span>
                          {node.hikePercent && (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#D94832]" />
                          )}
                        </div>
                        <p className="tabular-nums text-[11px] font-bold text-[#0B5D47]">
                          {node.price}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Supported Services Logo Marquee */}
        <section
          aria-label="Desteklenen Servisler"
          className="border-y border-[#E7E3DA] bg-[#FAF8F4]/70 py-6"
        >
          <div className="mx-auto max-w-6xl px-4 text-center sm:px-6">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#96928A]">
              Kullandığın 100+ servisi otomatik tanır
            </p>
          </div>

          <div className="marquee-wrap relative mt-3.5 overflow-hidden">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 z-10 w-14 bg-gradient-to-r from-[#F7F5F0] to-transparent sm:w-28"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 z-10 w-14 bg-gradient-to-l from-[#F7F5F0] to-transparent sm:w-28"
            />

            <div className="animate-marquee items-center">
              {[0, 1].map((dupIdx) => (
                <div
                  key={dupIdx}
                  aria-hidden={dupIdx === 1}
                  className="flex shrink-0 items-center gap-3 pr-3"
                >
                  {SUPPORTED_SERVICES.map((brand) => (
                    <span
                      key={`${dupIdx}-${brand}`}
                      className="inline-flex shrink-0 items-center rounded-full border border-[#E7E3DA] bg-[#FFFFFF]/85 px-4 py-1.5 text-xs font-semibold tracking-tight text-[#64625D]"
                    >
                      {brand}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 2. Nasıl Çalışır? */}
        <section id="nasil-calisir" className="scroll-mt-24 py-16 lg:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <Reveal>
              <div className="max-w-xl">
                <span className="text-xs font-bold uppercase tracking-wider text-[#0B5D47]">
                  Nasıl Çalışır?
                </span>
                <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-[#141413] sm:text-3xl">
                  Dakikalar içinde tüm aboneliklerine hakim ol.
                </h2>
              </div>
            </Reveal>

            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {[
                {
                  step: '01',
                  title: "Gmail'i Bağla veya Manuel Ekle",
                  desc: 'Sadece fatura ve abonelik maillerini salt okunur tarar, 30 saniyede listen hazır olur.',
                },
                {
                  step: '02',
                  title: 'Zamları & Kur Farkını Yakala',
                  desc: 'Sessizce artan fiyatları ve dövizli aboneliklerin güncel TL karşılığını anında gör.',
                },
                {
                  step: '03',
                  title: 'Yenileme Gelmeden Uyarıl',
                  desc: 'Ücretsiz denemeler bitmeden ve kartından çekim yapılmadan önce bildirim al.',
                },
              ].map((item, idx) => (
                <Reveal key={item.step} delayMs={idx * 90}>
                  <div className="flex h-full flex-col justify-between rounded-2xl border border-[#E7E3DA] bg-white p-6 shadow-card">
                    <div>
                      <span className="tabular-nums inline-flex h-8 items-center rounded-full border border-[#CBE0D8] bg-[#EAF3F0] px-3 text-xs font-extrabold text-[#0B5D47]">
                        {item.step}
                      </span>
                      <h3 className="mt-4 text-base font-bold tracking-tight text-[#141413]">
                        {item.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-[#64625D]">{item.desc}</p>
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* 3. Interactive Tabbed Product Showcase */}
        <section
          id="ozellikler"
          className="scroll-mt-24 border-t border-[#E7E3DA] bg-[#FAF8F4]/70 py-16 lg:py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <Reveal>
              <div className="mx-auto max-w-2xl text-center">
                <span className="text-xs font-bold uppercase tracking-wider text-[#0B5D47]">
                  Özellikler
                </span>
                <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-[#141413] sm:text-3xl">
                  Sessiz zamları ve dağınık faturaları yakalayan araçlar.
                </h2>
                <p className="mt-2 text-sm text-[#64625D]">
                  Loopay&apos;in öne çıkan üç yeteneğini giriş yapmadan hemen incele.
                </p>
              </div>
            </Reveal>

            {/* Segmented Tab Switcher */}
            <Reveal delayMs={80}>
              <div className="mt-7 flex justify-center">
                <div
                  role="tablist"
                  aria-label="Ürün Önizleme Sekmeleri"
                  className="inline-flex flex-wrap justify-center gap-1 rounded-2xl border border-[#E2DDD3] bg-[#EBE7DF] p-1"
                >
                  {(
                    [
                      { id: 'hikes', label: 'Zam Dedektörü', icon: TrendingUp },
                      { id: 'gmail', label: 'Gmail Tarama', icon: Mail },
                      { id: 'workspaces', label: 'Şahsi & Kurumsal', icon: Layers },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const active = showcaseTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setShowcaseTab(tab.id)}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                          active
                            ? 'bg-white text-[#141413] shadow-[0_1px_3px_rgba(20,20,19,0.08)]'
                            : 'text-[#64625D] hover:text-[#141413]'
                        }`}
                      >
                        <Icon
                          className={`h-3.5 w-3.5 ${active ? 'text-[#0B5D47]' : 'text-[#96928A]'}`}
                        />
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </Reveal>

            {/* Clean Floating Showcase Card */}
            <Reveal delayMs={140}>
              <div className="mx-auto mt-6 max-w-4xl overflow-hidden rounded-3xl border border-[#E7E3DA] bg-white p-6 shadow-[0_24px_64px_-32px_rgba(20,20,19,0.22)] sm:p-8">
                {/* Animated Tab Content */}
                <div
                  key={showcaseTab}
                  className="animate-[showcaseTabIn_280ms_ease-out]"
                >
                  {showcaseTab === 'hikes' && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#F6CFC8] bg-[#FDF0ED] px-4 py-3">
                        <div className="flex items-center gap-2.5 text-xs font-semibold text-[#141413]">
                          <span className="rounded-full bg-[#D94832] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                            Zam Dedektörü
                          </span>
                          <span>3 abonelikte son makbuza göre fiyat artışı tespit edildi</span>
                        </div>
                        <span className="tabular-nums text-xs font-extrabold text-[#D94832]">
                          +₺1.416,00 / yıl ek yük
                        </span>
                      </div>

                      <div className="divide-y divide-[#F0ECE4] rounded-2xl border border-[#E7E3DA] bg-white">
                        {SHOWCASE_HIKES.map((item) => (
                          <div
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                          >
                            <div className="flex items-center gap-3">
                              <ServiceLogo
                                name={item.name}
                                logoSlug={item.logoSlug}
                                domain={item.domain}
                                brandColor={item.brandColor}
                                size="sm"
                              />
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-bold text-[#141413]">
                                    {item.name}
                                  </span>
                                  <span className="tabular-nums rounded-full border border-[#F6CFC8] bg-[#FDF0ED] px-2 py-0.5 text-[10px] font-extrabold text-[#D94832]">
                                    ↑ %{item.percent}
                                  </span>
                                </div>
                                <p className="text-xs text-[#64625D]">{item.category}</p>
                              </div>
                            </div>

                            <div className="text-right">
                              <p className="tabular-nums text-xs text-[#96928A]">
                                <span className="line-through">{item.oldPrice}</span> →{' '}
                                <strong className="text-sm text-[#141413]">{item.newPrice}</strong>
                              </p>
                              <p className="tabular-nums text-[11px] font-bold text-[#D94832]">
                                {item.annualImpact}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E7E3DA] bg-[#FAF8F4] px-4 py-2.5 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#64625D]">
                          <RefreshCw className="h-3.5 w-3.5 text-[#0B5D47]" />
                          Canlı Kur Etkisi (USD / EUR → TRY)
                        </span>
                        <span className="tabular-nums font-bold text-[#141413]">
                          1 USD = ₺{formatRate(usdTry)} • 1 EUR = ₺{formatRate(eurTry)}
                        </span>
                      </div>
                    </div>
                  )}

                  {showcaseTab === 'gmail' && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#CBE0D8] bg-[#EAF3F0]/60 px-4 py-3">
                        <div className="flex items-center gap-2.5 text-xs font-semibold text-[#141413]">
                          <Mail className="h-4 w-4 text-[#0B5D47]" />
                          <span>Salt okunur Gmail taraması tamamlandı</span>
                        </div>
                        <span className="tabular-nums rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#0B5D47]">
                          3 abonelik takibe hazır
                        </span>
                      </div>

                      <div className="divide-y divide-[#F0ECE4] rounded-2xl border border-[#E7E3DA] bg-white">
                        {GMAIL_SCANNED_ITEMS.map((item) => (
                          <div
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#0B5D47] text-white">
                                <Check className="h-3.5 w-3.5" />
                              </span>
                              <ServiceLogo
                                name={item.name}
                                logoSlug={item.logoSlug}
                                domain={item.domain}
                                brandColor={item.brandColor}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="truncate text-sm font-bold text-[#141413]">
                                    {item.name}
                                  </span>
                                  <span className="rounded-full bg-[#EAF3F0] px-2 py-0.5 text-[10px] font-bold text-[#0B5D47]">
                                    {item.badge}
                                  </span>
                                  {item.hikePercent && (
                                    <span className="tabular-nums rounded-full border border-[#F6CFC8] bg-[#FDF0ED] px-2 py-0.5 text-[10px] font-extrabold text-[#D94832]">
                                      ↑ %{item.hikePercent}
                                    </span>
                                  )}
                                </div>
                                <p className="truncate text-[11px] text-[#64625D]">{item.sender}</p>
                              </div>
                            </div>

                            <span className="tabular-nums text-sm font-extrabold text-[#141413]">
                              {item.price}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E7E3DA] bg-[#FAF8F4] px-4 py-2.5 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#64625D]">
                          <ShieldCheck className="h-3.5 w-3.5 text-[#0B5D47]" />
                          Ham e-postalar yalnızca bellekte işlenir, sunucuda saklanmaz.
                        </span>
                        <span className="font-bold text-[#0B5D47]">Tek tıkla içe aktar →</span>
                      </div>
                    </div>
                  )}

                  {showcaseTab === 'workspaces' && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="inline-flex rounded-xl border border-[#E2DDD3] bg-[#EBE7DF] p-1">
                          <button
                            type="button"
                            onClick={() => setShowcaseWsMode('personal')}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                              showcaseWsMode === 'personal'
                                ? 'bg-white text-[#141413] shadow-sm'
                                : 'text-[#64625D] hover:text-[#141413]'
                            }`}
                          >
                            <UserIcon className="h-3.5 w-3.5" />
                            Şahsi Alan
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowcaseWsMode('business')}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                              showcaseWsMode === 'business'
                                ? 'bg-white text-[#141413] shadow-sm'
                                : 'text-[#64625D] hover:text-[#141413]'
                            }`}
                          >
                            <Building2 className="h-3.5 w-3.5" />
                            Kurumsal Ekip
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBE0D8] bg-[#EAF3F0] px-2.5 py-1 text-[11px] font-bold text-[#0B5D47]">
                            <BellRing className="h-3 w-3" />
                            Bitmeden 2 gün önce uyar
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-xl border border-[#DDD8CE] bg-[#FAF8F4] px-2.5 py-1 text-[11px] font-bold text-[#141413]">
                            <Download className="h-3 w-3 text-[#0B5D47]" />
                            CSV / JSON
                          </span>
                        </div>
                      </div>

                      {showcaseWsMode === 'personal' ? (
                        <div className="grid gap-3 sm:grid-cols-3">
                          {[
                            {
                              name: 'Netflix',
                              channel: 'Sanal Kart',
                              price: '₺229,99',
                              logoSlug: 'netflix',
                              domain: 'netflix.com',
                              color: '#E50914',
                            },
                            {
                              name: 'Spotify',
                              channel: 'App Store',
                              price: '₺59,99',
                              logoSlug: 'spotify',
                              domain: 'spotify.com',
                              color: '#1DB954',
                            },
                            {
                              name: 'ChatGPT Plus',
                              channel: 'Ana Kart',
                              price: '$20,00',
                              logoSlug: 'openai',
                              domain: 'chatgpt.com',
                              color: '#10A37F',
                            },
                          ].map((sub) => (
                            <div
                              key={sub.name}
                              className="rounded-2xl border border-[#E7E3DA] bg-[#FAF8F4] p-4"
                            >
                              <div className="flex items-center gap-2.5">
                                <ServiceLogo
                                  name={sub.name}
                                  logoSlug={sub.logoSlug}
                                  domain={sub.domain}
                                  brandColor={sub.color}
                                  size="sm"
                                />
                                <div>
                                  <p className="text-xs font-bold text-[#141413]">{sub.name}</p>
                                  <p className="text-[11px] text-[#64625D]">{sub.channel}</p>
                                </div>
                              </div>
                              <p className="tabular-nums mt-3 text-base font-extrabold text-[#141413]">
                                {sub.price}
                                <span className="text-xs font-medium text-[#96928A]"> / ay</span>
                              </p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          {[
                            {
                              name: 'AWS',
                              channel: 'Şirket Kartı',
                              price: '$145,00',
                              domain: 'aws.amazon.com',
                              color: '#FF9900',
                            },
                            {
                              name: 'Figma Pro',
                              channel: 'Kurumsal Sanal Kart',
                              price: '$30,00',
                              logoSlug: 'figma',
                              domain: 'figma.com',
                              color: '#A259FF',
                            },
                            {
                              name: 'Slack Pro',
                              channel: 'Kurumsal Sanal Kart',
                              price: '$26,25',
                              logoSlug: 'slack',
                              domain: 'slack.com',
                              color: '#4A154B',
                            },
                            {
                              name: 'GitHub Copilot',
                              channel: 'Şirket Kartı',
                              price: '$38,00',
                              logoSlug: 'github',
                              domain: 'github.com',
                              color: '#1F2937',
                            },
                          ].map((sub) => (
                            <div
                              key={sub.name}
                              className="rounded-2xl border border-[#E7E3DA] bg-[#FAF8F4] p-4"
                            >
                              <div className="flex items-center gap-2.5">
                                <ServiceLogo
                                  name={sub.name}
                                  logoSlug={sub.logoSlug}
                                  domain={sub.domain}
                                  brandColor={sub.color}
                                  size="sm"
                                />
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-bold text-[#141413]">
                                    {sub.name}
                                  </p>
                                  <p className="truncate text-[11px] text-[#64625D]">
                                    {sub.channel}
                                  </p>
                                </div>
                              </div>
                              <p className="tabular-nums mt-3 text-base font-extrabold text-[#141413]">
                                {sub.price}
                                <span className="text-xs font-medium text-[#96928A]"> / ay</span>
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#CBE0D8] bg-[#EAF3F0]/60 px-4 py-2.5 text-xs">
                        <span className="font-semibold text-[#0B5D47]">
                          {showcaseWsMode === 'personal'
                            ? 'Şahsi Aylık Özet (Canlı Kur Dahil)'
                            : 'Kurumsal Ekip Özeti • Reklamsız B2B Modu'}
                        </span>
                        <span className="tabular-nums font-extrabold text-[#141413]">
                          {showcaseWsMode === 'personal'
                            ? `≈ ₺${formatRate(289.98 + 20 * usdTry)} / ay`
                            : `≈ ₺${formatRate(239.25 * usdTry)} / ay`}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* 4. Gizli Maliyet ve Şeffaf Güvenlik Bloğu */}
        <section id="gizlilik" className="scroll-mt-24 border-t border-[#E7E3DA] py-16 lg:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <Reveal>
              <div className="rounded-3xl border border-[#CBE0D8] bg-[#EAF3F0] p-7 sm:p-10">
                <div className="max-w-2xl">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-bold text-[#0B5D47]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Gizlilik &amp; Güvenlik
                  </span>
                  <h2 className="mt-4 text-2xl font-extrabold tracking-tight text-[#141413] sm:text-3xl">
                    Finansal verin sadece sana ait.
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[#64625D]">
                    Loopay şeffaf ve minimalist bir mimariyle çalışır; kontrol her zaman sende
                    kalır.
                  </p>
                </div>

                <div className="mt-8 grid gap-4 md:grid-cols-3">
                  {[
                    {
                      icon: KeyRound,
                      title: 'Banka & Kart Şifresi İstenmez',
                      desc: 'Kart numarası, CVV veya internet bankacılığı giriş bilgisi asla talep edilmez; yalnızca okunabilir kart etiketi tutulur.',
                    },
                    {
                      icon: Eye,
                      title: 'Salt Okunur Gmail Erişimi',
                      desc: 'Sadece fatura ve satın alma makbuzları bellekte taranır; e-postaların saklanmaz, paylaşılmaz veya satılmaz.',
                    },
                    {
                      icon: Lock,
                      title: 'İstediğin An Dışa Aktar & Sil',
                      desc: 'Tüm abonelik kayıtlarını tek tıkla CSV ya da JSON yedeği olarak indir, istediğin zaman erişimi kaldır.',
                    },
                  ].map((pillar) => {
                    const Icon = pillar.icon;
                    return (
                      <div
                        key={pillar.title}
                        className="rounded-2xl border border-[#CBE0D8] bg-white p-5 shadow-[0_1px_3px_rgba(20,20,19,0.03)]"
                      >
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF3F0] text-[#0B5D47]">
                          <Icon className="h-4 w-4" />
                        </div>
                        <h3 className="mt-3.5 text-sm font-bold text-[#141413]">{pillar.title}</h3>
                        <p className="mt-1.5 text-xs leading-relaxed text-[#64625D]">
                          {pillar.desc}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* 5. Bottom CTA */}
        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-20">
          <Reveal>
            <div className="rounded-3xl border border-[#E7E3DA] bg-white px-6 py-12 text-center shadow-card sm:px-10">
              <h2 className="mx-auto max-w-xl text-2xl font-extrabold tracking-tight text-[#141413] sm:text-3xl">
                Unutulan aboneliklere daha fazla ödeme.
              </h2>
              <p className="mx-auto mt-3 max-w-md text-sm text-[#64625D]">
                Ücretsiz hesabını oluştur veya tek tıkla demo verisiyle Loopay deneyimini hemen
                keşfet.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={onGoRegister}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#0B5D47] px-5 py-3 text-sm font-bold text-white shadow-[0_4px_14px_-4px_rgba(11,93,71,0.45)] transition hover:bg-[#084736]"
                >
                  <span>Ücretsiz Başla</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={demoBusy}
                  onClick={() => void handleDemo()}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#DDD8CE] bg-[#FAF8F4] px-5 py-3 text-sm font-bold text-[#141413] transition hover:bg-white disabled:opacity-60"
                >
                  {demoBusy ? 'Demo Açılıyor...' : 'Demoyu İncele'}
                </button>
              </div>
            </div>
          </Reveal>
        </section>
      </main>

      {/* Minimal Footer */}
      <footer className="border-t border-[#E7E3DA] bg-[#F7F5F0] py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6">
          <div className="flex items-center gap-3">
            <LoopayLogo size={26} compact variant="emerald" />
            <span className="text-xs text-[#96928A]">© 2026 Loopay</span>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-[#64625D]">
            <button
              type="button"
              onClick={() => setLegalModal('privacy')}
              className="transition hover:text-[#141413]"
            >
              Gizlilik Politikası
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('terms')}
              className="transition hover:text-[#141413]"
            >
              Kullanım Koşulları
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('contact')}
              className="inline-flex items-center gap-1 transition hover:text-[#141413]"
            >
              <Mail className="h-3.5 w-3.5 text-[#0B5D47]" />
              İletişim
            </button>
          </div>
        </div>
      </footer>

      {/* Footer Info Modal */}
      {legalModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/35 p-4 backdrop-blur-[2px]"
          onClick={() => setLegalModal(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#E7E3DA] bg-white p-6 shadow-elevated"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#F0ECE4] pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#141413]">
                  {LEGAL_MODAL_CONTENT[legalModal].title}
                </h3>
                <p className="mt-0.5 text-xs text-[#64625D]">
                  {LEGAL_MODAL_CONTENT[legalModal].subtitle}
                </p>
              </div>
              <button
                type="button"
                aria-label="Kapat"
                onClick={() => setLegalModal(null)}
                className="rounded-lg p-1.5 text-[#96928A] transition hover:bg-[#FAF8F4] hover:text-[#141413]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs leading-relaxed text-[#64625D]">
              {LEGAL_MODAL_CONTENT[legalModal].paragraphs.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="rounded-xl bg-[#0B5D47] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#084736]"
              >
                Tamam
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
