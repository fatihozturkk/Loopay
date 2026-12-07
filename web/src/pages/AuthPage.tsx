import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { LoopayLogo } from '../components/LoopayLogo';
import { ServiceLogo } from '../components/ServiceLogo';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

interface AuthPageProps {
  initialMode?: 'login' | 'register';
  onNavigateHome?: () => void;
}

interface ScannerInvoiceItem {
  id: string;
  rawSender: string;
  rawSubject: string;
  rawTime: string;
  serviceName: string;
  logoSlug: string;
  domain: string;
  brandColor: string;
  amount: string;
  cycleLabel: string;
  badgeType: 'added' | 'hike';
  badgeLabel: string;
}

const SCANNER_INVOICES: ScannerInvoiceItem[] = [
  {
    id: 'google-one',
    rawSender: 'googleplay@google.com',
    rawSubject: 'Google One 2TB — 99,99 TL',
    rawTime: '14:08',
    serviceName: 'Google One',
    logoSlug: 'google',
    domain: 'one.google.com',
    brandColor: '#4285F4',
    amount: '₺99,99',
    cycleLabel: 'Aylık · 2 TB Depolama',
    badgeType: 'hike',
    badgeLabel: '↑ %36 Zam',
  },
  {
    id: 'spotify',
    rawSender: 'no-reply@spotify.com',
    rawSubject: 'Spotify makbuzunuz: 59,99 TL',
    rawTime: '11:42',
    serviceName: 'Spotify',
    logoSlug: 'spotify',
    domain: 'spotify.com',
    brandColor: '#1DB954',
    amount: '₺59,99',
    cycleLabel: 'Aylık · Bireysel',
    badgeType: 'added',
    badgeLabel: '✓ Eklendi',
  },
  {
    id: 'netflix',
    rawSender: 'billing@netflix.com',
    rawSubject: 'Yeni dönem faturanız: 229,99 TL',
    rawTime: '09:14',
    serviceName: 'Netflix',
    logoSlug: 'netflix',
    domain: 'netflix.com',
    brandColor: '#E50914',
    amount: '₺229,99',
    cycleLabel: 'Aylık · Standart Plan',
    badgeType: 'hike',
    badgeLabel: '↑ %21 Zam',
  },
  {
    id: 'aws',
    rawSender: 'aws-billing@amazon.com',
    rawSubject: 'AWS Billing Statement — $48.20',
    rawTime: '20:19',
    serviceName: 'AWS',
    logoSlug: 'amazonaws',
    domain: 'aws.amazon.com',
    brandColor: '#FF9900',
    amount: '$48,20',
    cycleLabel: 'Aylık · Altyapı Gideri',
    badgeType: 'added',
    badgeLabel: '✓ Eklendi',
  },
  {
    id: 'youtube',
    rawSender: 'noreply@youtube.com',
    rawSubject: 'YouTube Premium yenilendi: 79,99 TL',
    rawTime: '22:50',
    serviceName: 'YouTube Premium',
    logoSlug: 'youtube',
    domain: 'youtube.com',
    brandColor: '#FF0000',
    amount: '₺79,99',
    cycleLabel: 'Aylık · Bireysel',
    badgeType: 'hike',
    badgeLabel: '↑ %38 Zam',
  },
  {
    id: 'chatgpt',
    rawSender: 'receipts@openai.com',
    rawSubject: 'Receipt from OpenAI, LLC — $20.00',
    rawTime: '18:03',
    serviceName: 'ChatGPT Plus',
    logoSlug: 'openai',
    domain: 'openai.com',
    brandColor: '#10A37F',
    amount: '$20,00',
    cycleLabel: 'Aylık · Plus Üyelik',
    badgeType: 'added',
    badgeLabel: '✓ Eklendi',
  },
  {
    id: 'figma',
    rawSender: 'billing@figma.com',
    rawSubject: 'Invoice #FG-9042 paid ($15.00)',
    rawTime: '16:25',
    serviceName: 'Figma',
    logoSlug: 'figma',
    domain: 'figma.com',
    brandColor: '#0ACF83',
    amount: '$15,00',
    cycleLabel: 'Aylık · Kurumsal Koltuk',
    badgeType: 'added',
    badgeLabel: '✓ Eklendi',
  },
];

function GoogleMark() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function SlipBarcodeStrip() {
  return (
    <svg
      width="16"
      height="46"
      viewBox="0 0 16 46"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0 opacity-75"
      aria-hidden="true"
    >
      <rect x="1" y="2" width="14" height="3" rx="0.5" fill="#706D66" />
      <rect x="2" y="7" width="12" height="1.5" rx="0.4" fill="#8C8A84" />
      <rect x="1" y="10.5" width="14" height="2.5" rx="0.5" fill="#6C6A64" />
      <rect x="3" y="15" width="11" height="1.5" rx="0.4" fill="#8C8A84" />
      <rect x="1" y="18.5" width="14" height="3.5" rx="0.5" fill="#595752" />
      <rect x="2" y="24" width="12" height="1.5" rx="0.4" fill="#8C8A84" />
      <rect x="1" y="27.5" width="14" height="2" rx="0.5" fill="#6C6A64" />
      <rect x="1" y="31.5" width="14" height="3" rx="0.5" fill="#706D66" />
      <rect x="3" y="36.5" width="11" height="1.5" rx="0.4" fill="#8C8A84" />
      <rect x="1" y="40" width="14" height="3.5" rx="0.5" fill="#595752" />
    </svg>
  );
}

function LoopayAssistantBotSvg() {
  return (
    <svg
      viewBox="0 0 136 210"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-[136px] h-[210px] overflow-visible select-none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="botCeramicBody" x1="12" y1="22" x2="78" y2="178" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="68%" stopColor="#FAF9F6" />
          <stop offset="100%" stopColor="#F2EFE7" />
        </linearGradient>
        <linearGradient id="botHeadShell" x1="12" y1="22" x2="72" y2="82" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#F6F4EE" />
        </linearGradient>
        <linearGradient id="botOpticalCone" x1="133" y1="104" x2="470" y2="104" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="rgba(11, 93, 71, 0.08)" />
          <stop offset="48%" stopColor="rgba(11, 93, 71, 0.03)" />
          <stop offset="100%" stopColor="rgba(11, 93, 71, 0)" />
        </linearGradient>
        <linearGradient id="botLaserLine" x1="133" y1="104" x2="470" y2="104" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0B5D47" stopOpacity="0.55" />
          <stop offset="76%" stopColor="#0B5D47" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#0B5D47" stopOpacity="0.06" />
        </linearGradient>
        <filter id="botDropShadow" x="-12%" y="-8%" width="140%" height="130%">
          <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#141413" floodOpacity="0.06" />
        </filter>
      </defs>

      {/* Soft Architectural Contact Shadow */}
      <ellipse cx="44" cy="198" rx="34" ry="5.5" fill="#141413" fillOpacity="0.06" />

      {/* Gentle Hover / Breathing Bot Group */}
      <g className="animate-bot-bob" filter="url(#botDropShadow)">
        {/* Minimal Left Ceramic Fin (flush-left x="1" aligned with headline grid) */}
        <path
          d="M12 104C6 105 1 112 1 122C1 132 5 140 12 142"
          fill="#FAF9F6"
          stroke="#D8D3C8"
          strokeWidth="1.5"
          strokeLinecap="round"
        />

        {/* Sculpted Ceramic EVE-Inspired Torso */}
        <path
          d="M12 102C12 92 20 86 30 86H58C68 86 76 92 76 102V132C76 160 62 180 44 180C26 180 12 160 12 132V102Z"
          fill="url(#botCeramicBody)"
          stroke="#D8D3C8"
          strokeWidth="1.5"
        />

        {/* Subtle Inner Ceramic Contour */}
        <path
          d="M22 90H66"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeLinecap="round"
        />

        {/* Tasteful Chest Status Emblem + LOOPAY Micro-Label */}
        <rect
          x="21"
          y="112"
          width="44"
          height="20"
          rx="6"
          fill="#FAF9F6"
          stroke="#E7E3DA"
          strokeWidth="1.1"
        />
        <circle cx="28" cy="122" r="2.2" fill="#0B5D47" />
        <text
          x="33.5"
          y="124.2"
          fill="#141413"
          fontSize="6.3"
          fontWeight="700"
          letterSpacing="0.14em"
          fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
        >
          LOOPAY
        </text>

        {/* Subtle Articulated Neck Collar */}
        <rect
          x="36"
          y="78"
          width="16"
          height="9"
          rx="4"
          fill="#EFECE5"
          stroke="#D8D3C8"
          strokeWidth="1.3"
        />

        {/* Floating Domed Ceramic Head (flush-left x="10") */}
        <rect
          x="10"
          y="22"
          width="68"
          height="57"
          rx="27"
          fill="url(#botHeadShell)"
          stroke="#D8D3C8"
          strokeWidth="1.5"
        />
        {/* Crisp Top Ceramic Highlight */}
        <path
          d="M27 25.5H61"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeLinecap="round"
        />

        {/* Deep Charcoal Visor Pill (#141413) */}
        <rect
          x="19"
          y="35"
          width="52"
          height="32"
          rx="16"
          fill="#141413"
        />
        {/* Faint Curved Glass Reflection on Visor */}
        <path
          d="M26 40.5C32 37.5 48 37.5 58 40"
          stroke="#FFFFFF"
          strokeOpacity="0.14"
          strokeWidth="1.3"
          strokeLinecap="round"
        />

        {/* Expressive Minimalist Pill-Shaped Eyes (with subtle blink & emerald/coral sync) */}
        <g className="animate-bot-blink">
          {/* Emerald Eyes (Standard State) */}
          <g className="animate-bot-eyes-emerald">
            <rect x="36" y="45" width="7.5" height="12" rx="3.75" fill="#34D399" />
            <rect x="52.5" y="45" width="7.5" height="12" rx="3.75" fill="#34D399" />
          </g>

          {/* Coral Red Eyes (Price Hike Detected) */}
          <g className="animate-led-coral">
            <rect x="36" y="45" width="7.5" height="12" rx="3.75" fill="#D94832" />
            <rect x="52.5" y="45" width="7.5" height="12" rx="3.75" fill="#D94832" />
          </g>
        </g>

        {/* Articulated Right Scanning Arm + Held Optical Scanner + Synced Beam */}
        <g className="animate-bot-arm">
          {/* Shoulder Ball Joint */}
          <circle cx="72" cy="108" r="8.5" fill="#FFFFFF" stroke="#D8D3C8" strokeWidth="1.5" />
          <circle cx="72" cy="108" r="2.6" fill="#0B5D47" fillOpacity="0.8" />

          {/* Sleek Ceramic Forearm */}
          <rect
            x="73"
            y="102"
            width="28"
            height="11"
            rx="5.5"
            fill="#FAF9F6"
            stroke="#D8D3C8"
            strokeWidth="1.5"
          />

          {/* Wrist Grip Cuff */}
          <rect
            x="96"
            y="100"
            width="8"
            height="15"
            rx="3.5"
            fill="#EFECE5"
            stroke="#D8D3C8"
            strokeWidth="1.3"
          />

          {/* Held Light-Toned Loopay Optical Scanner */}
          <rect
            x="101"
            y="95"
            width="29"
            height="18"
            rx="5.5"
            fill="#FFFFFF"
            stroke="#D8D3C8"
            strokeWidth="1.4"
          />
          <line x1="106" y1="104" x2="118" y2="104" stroke="#E7E3DA" strokeWidth="1.2" strokeLinecap="round" />

          {/* Held Scanner Tiny Status Dot (Emerald / Coral synced) */}
          <circle cx="110" cy="99.5" r="2" fill="#0B5D47" className="animate-bot-eyes-emerald" />
          <circle cx="110" cy="99.5" r="2" fill="#D94832" className="animate-led-coral" />

          {/* Deep Emerald Lens Bezel at Scanner Tip */}
          <rect x="128" y="98" width="4.5" height="12" rx="2" fill="#0B5D47" />
          <line x1="132.5" y1="100" x2="132.5" y2="108" stroke="#34D399" strokeOpacity="0.7" strokeWidth="1" strokeLinecap="round" />

          {/* Sweeping Deep Emerald Optical Cone & 1px Crisp Beam (moves with arm!) */}
          <polygon points="133,104 470,66 470,142" fill="url(#botOpticalCone)" />
          <line
            x1="133"
            y1="104"
            x2="470"
            y2="104"
            stroke="url(#botLaserLine)"
            strokeWidth="1"
          />
        </g>
      </g>
    </svg>
  );
}

const STREAM_ROWS = [...SCANNER_INVOICES, ...SCANNER_INVOICES];

function LiveInvoiceScannerStage() {
  return (
    <div className="hidden lg:flex flex-col justify-center pr-2">
      <div className="max-w-[540px]">
        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#EBF5F1] border border-[#0B5D47]/15 text-[11px] font-semibold tracking-[0.06em] uppercase text-[#0B5D47]">
          <span className="w-1.5 h-1.5 rounded-full bg-[#0B5D47]" />
          Canlı Fatura Tarayıcı
        </div>

        <h2 className="mt-4 text-[28px] leading-[1.18] font-semibold tracking-[-0.025em] text-[#141413]">
          Faturalar gelir, Loopay sessizce ayıklar.
        </h2>
        <p className="mt-2.5 text-[14px] leading-relaxed text-[#6C6A64]">
          Salt okunur Gmail taraması aboneliklerini, yenileme günlerini ve gizli
          fiyat artışlarını tek satır veri kaydetmeden yakalar.
        </p>

        <div
          className="relative h-[448px] w-full mt-7 pointer-events-none select-none flex items-center"
          aria-hidden="true"
        >
          {/* Left: Minimalist Editorial Loopay Assistant Robot with Articulated Arm & Beam (flush-left aligned) */}
          <div className="relative w-[136px] shrink-0 z-20 flex items-center justify-start">
            <LoopayAssistantBotSvg />
          </div>

          {/* Right: Downward-Flowing Split-Mask Invoice Stream */}
          <div className="relative flex-1 min-w-0 h-full ml-6">
            {/* Top Viewport (Above Laser): Unscanned warm-paper raw Gmail slips with left barcode */}
            <div className="absolute inset-x-0 top-0 bottom-1/2 overflow-hidden z-10">
              <div className="relative h-[200%] top-0">
                <div className="animate-invoice-scan-down flex flex-col">
                  {STREAM_ROWS.map((item, idx) => (
                    <div key={`raw-${item.id}-${idx}`} className="pb-3.5">
                      <div className="h-[76px] rounded-xl px-3 bg-[#EFECE5] border border-[#E2DDD3] flex items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <SlipBarcodeStrip />
                          <div className="w-7 h-7 rounded-lg bg-[#E4E0D6] border border-[#D8D3C8] flex items-center justify-center text-[#8C8A84] shrink-0">
                            <Mail className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-mono text-[11px] font-medium text-[#6C6A64] truncate">
                              {item.rawSender}
                            </div>
                            <div className="font-mono text-[10.5px] text-[#8C8A84] truncate mt-0.5">
                              {item.rawSubject}
                            </div>
                          </div>
                        </div>

                        <span className="text-[10.5px] font-mono tabular-nums text-[#8C8A84] shrink-0">
                          {item.rawTime}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Bottom Viewport (At & Below Laser): Scanned crisp #FFFFFF Loopay cards */}
            <div className="absolute inset-x-0 top-1/2 bottom-0 overflow-hidden z-10">
              <div className="relative h-[200%] -top-full">
                <div className="animate-invoice-scan-down flex flex-col">
                  {STREAM_ROWS.map((item, idx) => (
                    <div key={`parsed-${item.id}-${idx}`} className="pb-3.5">
                      <div className="h-[76px] rounded-xl px-3.5 bg-white border border-[#E7E3DA] shadow-[0_3px_12px_rgba(20,20,19,0.05)] flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ServiceLogo
                            name={item.serviceName}
                            logoSlug={item.logoSlug}
                            domain={item.domain}
                            brandColor={item.brandColor}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="text-[13px] font-semibold text-[#141413] truncate">
                              {item.serviceName}
                            </div>
                            <div className="text-[11px] text-[#6C6A64] truncate">
                              {item.cycleLabel}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span className="text-[13px] font-semibold tabular-nums text-[#141413]">
                            {item.amount}
                          </span>
                          {item.badgeType === 'hike' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FDF0ED] border border-[#D94832]/20 text-[10px] font-semibold text-[#D94832] tabular-nums">
                              <TrendingUp className="w-2.5 h-2.5" />
                              {item.badgeLabel.replace('↑ ', '')}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EAF3F0] border border-[#0B5D47]/20 text-[10px] font-medium text-[#0B5D47]">
                              <Check className="w-2.5 h-2.5" />
                              Eklendi
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Brief Optical Accent on Left Barcode Edge at Laser Seam */}
            <div className="animate-barcode-flash absolute left-1 top-1/2 -translate-y-1/2 w-1.5 h-10 rounded-full bg-[#0B5D47] blur-[3px] z-[22] pointer-events-none" />

            {/* Top & Bottom Soft Warm-Cream Fade Masks */}
            <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-[#F7F5F0] via-[#F7F5F0]/85 to-transparent z-[15] pointer-events-none" />
            <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#F7F5F0] via-[#F7F5F0]/85 to-transparent z-[15] pointer-events-none" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function AuthPage({ initialMode = 'login', onNavigateHome }: AuthPageProps) {
  const {
    api,
    loginWithToken,
    loginDemo,
    googleConfigured,
    oauthError,
    clearOauthError,
    startGoogleLogin,
  } = useAuth();
  const { showToast } = useToast();

  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [demoSubmitting, setDemoSubmitting] = useState(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      showToast('Lütfen e-posta ve şifre alanlarını doldurun.', 'error');
      return;
    }
    if (mode === 'register' && password.length < 6) {
      showToast('Şifre en az 6 karakter olmalıdır.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await api.login({ email: email.trim(), password });
        await loginWithToken(res.access_token, res.user);
        showToast('Tekrar hoş geldin!', 'success');
      } else {
        const res = await api.register({
          email: email.trim(),
          full_name: fullName.trim() || email.split('@')[0],
          password,
        });
        await loginWithToken(res.access_token, res.user);
        showToast('Hesabın oluşturuldu.', 'success');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'İşlem başarısız oldu.';
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemo = async () => {
    setDemoSubmitting(true);
    try {
      await loginDemo();
      showToast('Demo verileriyle giriş yapıldı.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Demo modu başlatılamadı.';
      showToast(msg, 'error');
    } finally {
      setDemoSubmitting(false);
    }
  };

  const handleBackHome = () => {
    if (onNavigateHome) {
      onNavigateHome();
      return;
    }
    window.history.pushState({}, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  return (
    <div className="min-h-screen bg-[#F7F5F0] text-[#141413] flex flex-col">
      {/* Minimal Top Bar */}
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-8 py-5 flex items-center justify-between">
        <button
          type="button"
          onClick={handleBackHome}
          className="inline-flex items-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B5D47]/40 rounded-lg"
          aria-label="Loopay Ana Sayfa"
        >
          <LoopayLogo size={30} compact variant="emerald" />
        </button>

        <button
          type="button"
          onClick={handleBackHome}
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#6C6A64] hover:text-[#141413] transition-colors px-2.5 py-1.5 rounded-lg hover:bg-[#EFECE4]/70"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Ana Sayfaya Dön
        </button>
      </header>

      {/* Main Two-Column Desktop Layout (Auth Card only on mobile) */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-4 sm:py-8 grid grid-cols-1 lg:grid-cols-[1.12fr_0.88fr] gap-10 lg:gap-12 items-center">
        {/* Left Stage: Live Invoice Scanner (Desktop only) */}
        <LiveInvoiceScannerStage />

        {/* Right Column: Clean Auth Card */}
        <div className="w-full flex flex-col items-center lg:items-end justify-center">
          <div className="w-full max-w-[420px]">
            <div className="bg-white rounded-2xl border border-[#E7E3DA] shadow-[0_12px_36px_-14px_rgba(20,20,19,0.08)] p-6 sm:p-8 animate-auth-card">
              <div className="mb-6">
                <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#141413]">
                  {mode === 'login' ? 'Tekrar hoş geldin' : 'Hesabını oluştur'}
                </h1>
                <p className="mt-1 text-[13.5px] text-[#6C6A64]">
                  {mode === 'login'
                    ? 'Aboneliklerini ve fiyat değişimlerini takip et.'
                    : 'Dakikalar içinde aboneliklerini kontrol altına al.'}
                </p>
              </div>

              {/* Mode Switcher */}
              <div className="relative grid grid-cols-2 p-1 rounded-xl bg-[#F2EFE9] border border-[#E7E3DA]/80 mb-5">
                <div
                  aria-hidden="true"
                  className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg bg-white shadow-[0_1px_3px_rgba(20,20,19,0.08)] transition-transform duration-200 ease-out ${
                    mode === 'register' ? 'translate-x-full' : 'translate-x-0'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className={`relative z-10 py-2 text-[13px] font-medium rounded-lg transition-colors ${
                    mode === 'login'
                      ? 'text-[#141413]'
                      : 'text-[#6C6A64] hover:text-[#141413]'
                  }`}
                >
                  Giriş Yap
                </button>
                <button
                  type="button"
                  onClick={() => setMode('register')}
                  className={`relative z-10 py-2 text-[13px] font-medium rounded-lg transition-colors ${
                    mode === 'register'
                      ? 'text-[#141413]'
                      : 'text-[#6C6A64] hover:text-[#141413]'
                  }`}
                >
                  Hesap Oluştur
                </button>
              </div>

              {/* OAuth Error Banner */}
              {oauthError && (
                <div className="mb-4 p-3 rounded-xl bg-[#FDF0ED] border border-[#D94832]/25 flex items-start justify-between gap-2 text-[12.5px] text-[#B93824]">
                  <span>
                    {oauthError === 'gmail_scope_missing'
                      ? 'Gmail okuma izni verilmedi. Açılacak Google ekranında e-posta okuma kutucuğunu işaretleyip tekrar deneyin.'
                      : oauthError}
                  </span>
                  <button
                    type="button"
                    onClick={clearOauthError}
                    className="text-[#B93824]/70 hover:text-[#B93824] font-semibold px-1"
                    aria-label="Hatayı kapat"
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* Google OAuth Button */}
              <button
                type="button"
                onClick={() => startGoogleLogin()}
                disabled={!googleConfigured || submitting || demoSubmitting}
                className="w-full h-11 rounded-xl border border-[#E7E3DA] bg-white hover:bg-[#FAF9F6] active:scale-[0.99] transition-all flex items-center justify-center gap-2.5 text-[13.5px] font-medium text-[#141413] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <GoogleMark />
                <span>
                  {mode === 'login' ? 'Google ile Giriş Yap' : 'Google ile Devam Et'}
                </span>
              </button>

              {!googleConfigured && (
                <p className="mt-1.5 text-[11px] text-[#8C8A84] text-center">
                  Google girişi şu an yapılandırılmamış.
                </p>
              )}

              {/* Divider */}
              <div className="relative my-5 flex items-center">
                <div className="flex-1 border-t border-[#E7E3DA]" />
                <span className="px-3 text-[11.5px] font-medium text-[#8C8A84]">
                  veya e-posta ile
                </span>
                <div className="flex-1 border-t border-[#E7E3DA]" />
              </div>

              {/* Email / Password Form */}
              <form onSubmit={handleSubmit} className="space-y-3.5">
                {mode === 'register' && (
                  <div>
                    <label
                      htmlFor="auth-full-name"
                      className="block text-[12.5px] font-medium text-[#454440] mb-1.5"
                    >
                      Ad Soyad
                    </label>
                    <input
                      id="auth-full-name"
                      type="text"
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Örn. Ayşe Yılmaz"
                      className="w-full h-10.5 px-3.5 rounded-xl border border-[#E7E3DA] bg-[#FCFBF8] text-[13.5px] text-[#141413] placeholder:text-[#A3A099] focus:outline-none focus:bg-white focus:border-[#0B5D47] focus:ring-2 focus:ring-[#0B5D47]/15 transition-all"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-[12.5px] font-medium text-[#454440] mb-1.5"
                  >
                    E-posta
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ornek@posta.com"
                    className="w-full h-10.5 px-3.5 rounded-xl border border-[#E7E3DA] bg-[#FCFBF8] text-[13.5px] text-[#141413] placeholder:text-[#A3A099] focus:outline-none focus:bg-white focus:border-[#0B5D47] focus:ring-2 focus:ring-[#0B5D47]/15 transition-all"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="auth-password"
                      className="block text-[12.5px] font-medium text-[#454440]"
                    >
                      Şifre
                    </label>
                    {mode === 'register' && (
                      <span className="text-[11px] text-[#8C8A84]">
                        En az 6 karakter
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={
                        mode === 'login' ? 'current-password' : 'new-password'
                      }
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full h-10.5 pl-3.5 pr-10 rounded-xl border border-[#E7E3DA] bg-[#FCFBF8] text-[13.5px] text-[#141413] placeholder:text-[#A3A099] focus:outline-none focus:bg-white focus:border-[#0B5D47] focus:ring-2 focus:ring-[#0B5D47]/15 transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#8C8A84] hover:text-[#141413] transition-colors"
                      aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || demoSubmitting}
                  className="w-full h-11 mt-1 rounded-xl bg-[#0B5D47] hover:bg-[#084938] active:scale-[0.99] text-white text-[13.5px] font-medium transition-all flex items-center justify-center gap-2 shadow-[0_4px_14px_rgba(11,93,71,0.22)] disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{mode === 'login' ? 'Giriş Yap' : 'Hesap Oluştur'}</span>
                </button>
              </form>

              {/* Demo Mode Divider & Button */}
              <div className="mt-5 pt-4 border-t border-[#E7E3DA]/80">
                <button
                  type="button"
                  onClick={handleDemo}
                  disabled={submitting || demoSubmitting}
                  className="w-full h-10.5 rounded-xl border border-[#E7E3DA] bg-[#FAF9F6] hover:bg-[#F2EFE9] active:scale-[0.99] text-[13px] font-medium text-[#3F3E3B] transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {demoSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Demo Modu ile İncele</span>
                </button>
              </div>
            </div>

            {/* Quiet 3-Item Trust Strip */}
            <div className="mt-4 px-2 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11.5px] text-[#8C8A84]">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#0B5D47]/80" />
                Kart bilgisi saklanmaz
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#0B5D47]/80" />
                Salt okunur Gmail
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Trash2 className="w-3.5 h-3.5 text-[#0B5D47]/80" />
                İstediğin an sil
              </span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
