import type { WorkspaceType } from './types';

export const LOOPAY_COLORS = {
  navy: '#0F294A',
  navyLight: '#173A67',
  navyDeep: '#091B33',
  cyan: '#0EA5E9',
  cyanBright: '#06B6D4',
  skySoft: '#E0F2FE',
  background: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceMuted: '#F1F5F9',
  border: '#E2E8F0',
  borderLight: '#EEF2F6',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  success: '#10B981',
  successSoft: '#ECFDF5',
  warning: '#F59E0B',
  warningSoft: '#FFFBEB',
  danger: '#EF4444',
  dangerSoft: '#FEF2F2',
  purple: '#8B5CF6',
  purpleSoft: '#F5F3FF',
} as const;

export const CATEGORY_COLORS: Record<string, string> = {
  'Yazılım & AI': '#0EA5E9',
  'Yayın & Medya': '#F97316',
  'Müzik': '#10B981',
  'Tasarım': '#8B5CF6',
  'Bulut & Altyapı': '#0F294A',
  'Verimlilik': '#06B6D4',
  'Oyun & İletişim': '#EC4899',
  'İletişim': '#EC4899',
  'Depolama': '#3B82F6',
  'Diğer': '#64748B',
};

export const CATEGORIES = Object.keys(CATEGORY_COLORS);

export const PAYMENT_LABEL_PRESETS: Record<WorkspaceType, string[]> = {
  personal: [
    'Sanal Kart',
    'Ana Kart',
    'App Store',
    'Google Play',
    'Banka Hesabı',
  ],
  business: [
    'Şirket Kartı',
    'Kurumsal Sanal Kart',
    'Şirket Faturalama',
    'AWS / Cloud Fatura',
    'Muhasebe Havale',
  ],
};
