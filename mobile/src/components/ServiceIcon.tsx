import { StyleSheet, Text, View } from 'react-native';

const ICON_MAP: Record<string, string> = {
  netflix: 'N',
  spotify: 'S',
  youtube: '▶',
  icloud: '☁',
  amazon: 'a',
  disney: 'D+',
  blutv: 'B',
  openai: 'AI',
  anthropic: 'C',
  github: 'GH',
  notion: 'N',
  canva: 'C',
  adobe: 'Ae',
  figma: 'F',
  aws: 'aws',
  vercel: '▲',
  google: 'G',
  google_one: 'G1',
  exxen: 'EX',
  gain: 'G',
  mubi: 'M',
  tod: 'T',
  apple_music: '♪',
  dropbox: 'DB',
  cursor: 'Cu',
  midjourney: 'MJ',
  xbox: 'XB',
  playstation: 'PS',
  discord: 'DC',
  telegram: 'TG',
  supabase: 'SB',
  digitalocean: 'DO',
  slack: '#',
  microsoft: 'M',
  linear: 'L',
  linkedin: 'in',
  hetzner: 'H',
};

export function ServiceIcon({
  name,
  iconKey,
  brandColor,
  size = 42,
}: {
  name: string;
  iconKey?: string | null;
  brandColor?: string | null;
  size?: number;
}) {
  const label =
    ICON_MAP[(iconKey ?? '').toLowerCase()] ??
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('')
      .slice(0, 2);

  return (
    <View
      style={[
        styles.box,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.28),
          backgroundColor: brandColor || '#0F294A',
        },
      ]}
    >
      <Text style={[styles.text, { fontSize: size <= 34 ? 12 : 14 }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
});
