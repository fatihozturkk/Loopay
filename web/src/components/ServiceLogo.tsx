import { useEffect, useState } from 'react';

const ICON_FALLBACK_META: Record<string, { slug?: string; domain?: string; monogram: string }> = {
  netflix: { slug: 'netflix', domain: 'netflix.com', monogram: 'N' },
  spotify: { slug: 'spotify', domain: 'spotify.com', monogram: 'S' },
  youtube: { slug: 'youtube', domain: 'youtube.com', monogram: 'YT' },
  icloud: { slug: 'icloud', domain: 'icloud.com', monogram: 'iC' },
  amazon: { domain: 'amazon.com', monogram: 'a' },
  disney: { domain: 'disneyplus.com', monogram: 'D+' },
  blutv: { domain: 'blutv.com', monogram: 'B' },
  exxen: { domain: 'exxen.com', monogram: 'EX' },
  gain: { domain: 'gain.tv', monogram: 'G' },
  mubi: { domain: 'mubi.com', monogram: 'M' },
  tod: { domain: 'todtv.com.tr', monogram: 'T' },
  apple_music: { slug: 'applemusic', domain: 'music.apple.com', monogram: '♪' },
  google_one: { slug: 'google', domain: 'one.google.com', monogram: 'G1' },
  dropbox: { slug: 'dropbox', domain: 'dropbox.com', monogram: 'DB' },
  openai: { domain: 'chatgpt.com', monogram: 'AI' },
  anthropic: { slug: 'claude', domain: 'claude.ai', monogram: 'C' },
  github: { slug: 'github', domain: 'github.com', monogram: 'GH' },
  cursor: { domain: 'cursor.com', monogram: 'Cu' },
  midjourney: { domain: 'midjourney.com', monogram: 'MJ' },
  notion: { slug: 'notion', domain: 'notion.so', monogram: 'N' },
  canva: { slug: 'canva', domain: 'canva.com', monogram: 'C' },
  adobe: { domain: 'adobe.com', monogram: 'Ae' },
  figma: { slug: 'figma', domain: 'figma.com', monogram: 'F' },
  xbox: { domain: 'xbox.com', monogram: 'XB' },
  playstation: { slug: 'playstation', domain: 'playstation.com', monogram: 'PS' },
  discord: { slug: 'discord', domain: 'discord.com', monogram: 'DC' },
  telegram: { slug: 'telegram', domain: 'telegram.org', monogram: 'TG' },
  aws: { domain: 'aws.amazon.com', monogram: 'aws' },
  vercel: { slug: 'vercel', domain: 'vercel.com', monogram: '▲' },
  supabase: { slug: 'supabase', domain: 'supabase.com', monogram: 'SB' },
  digitalocean: { slug: 'digitalocean', domain: 'digitalocean.com', monogram: 'DO' },
  google: { slug: 'google', domain: 'workspace.google.com', monogram: 'G' },
  slack: { slug: 'slack', domain: 'slack.com', monogram: '#' },
  microsoft: { domain: 'microsoft.com', monogram: 'M' },
  linear: { slug: 'linear', domain: 'linear.app', monogram: 'L' },
  linkedin: { domain: 'linkedin.com', monogram: 'in' },
  hetzner: { slug: 'hetzner', domain: 'hetzner.com', monogram: 'H' },
};

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `rgba(11, 93, 71, ${alpha})`;
  }
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function ServiceLogo({
  name,
  logoSlug,
  domain,
  iconKey,
  brandColor,
  size = 'md',
}: {
  name: string;
  logoSlug?: string | null;
  domain?: string | null;
  iconKey?: string | null;
  brandColor?: string | null;
  size?: 'sm' | 'md' | 'lg';
}) {
  const key = (iconKey ?? '').toLowerCase();
  const fallbackMeta = ICON_FALLBACK_META[key];

  const resolvedSlug = logoSlug ?? fallbackMeta?.slug ?? null;
  const resolvedDomain = domain ?? fallbackMeta?.domain ?? null;
  const resolvedColor = brandColor || '#0B5D47';
  const cleanHex = resolvedColor.replace('#', '').trim() || '0B5D47';

  const initialStage = resolvedSlug ? 0 : resolvedDomain ? 1 : 2;
  const [stage, setStage] = useState<number>(initialStage);

  useEffect(() => {
    setStage(resolvedSlug ? 0 : resolvedDomain ? 1 : 2);
  }, [name, resolvedSlug, resolvedDomain]);

  const monogram =
    fallbackMeta?.monogram ??
    (name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('')
      .slice(0, 2) ||
      'L');

  const boxSize =
    size === 'sm'
      ? 'h-8 w-8 rounded-lg'
      : size === 'lg'
        ? 'h-12 w-12 rounded-2xl'
        : 'h-10 w-10 rounded-xl';

  const imgSize = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-6 w-6' : 'h-5 w-5';
  const textSize = size === 'sm' ? 'text-[11px]' : size === 'lg' ? 'text-sm' : 'text-xs';

  const imgSrc =
    stage === 0 && resolvedSlug
      ? `https://cdn.simpleicons.org/${encodeURIComponent(resolvedSlug)}/${encodeURIComponent(cleanHex)}`
      : stage <= 1 && resolvedDomain
        ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(resolvedDomain)}&sz=128`
        : null;

  const handleError = () => {
    if (stage === 0 && resolvedDomain) {
      setStage(1);
    } else {
      setStage(2);
    }
  };

  return (
    <div
      className={`flex shrink-0 items-center justify-center overflow-hidden border transition-colors ${boxSize}`}
      style={{
        backgroundColor: hexToRgba(resolvedColor, 0.12),
        borderColor: hexToRgba(resolvedColor, 0.22),
      }}
      aria-hidden="true"
    >
      {imgSrc ? (
        <img
          src={imgSrc}
          alt={name}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={handleError}
          className={`object-contain ${imgSize} ${stage === 1 ? 'rounded-sm' : ''}`}
        />
      ) : (
        <span className={`font-extrabold tracking-tight ${textSize}`} style={{ color: resolvedColor }}>
          {monogram}
        </span>
      )}
    </div>
  );
}
