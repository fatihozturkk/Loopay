import type { BillingCycle, Currency, SubscriptionStatus, WorkspaceType } from './types';

const CURRENCY_SYMBOLS: Record<Currency, string> = {
  TRY: '₺',
  USD: '$',
  EUR: '€',
};

export function formatCurrency(amount: number, currency: Currency = 'TRY'): string {
  const symbol = CURRENCY_SYMBOLS[currency] ?? '₺';
  const safe = Number.isFinite(amount) ? amount : 0;
  try {
    const formatted = new Intl.NumberFormat('tr-TR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safe);
    return `${symbol}${formatted}`;
  } catch {
    return `${symbol}${safe.toFixed(2)}`;
  }
}

export function formatTry(amount: number): string {
  return formatCurrency(amount, 'TRY');
}

const MONTHS_TR = [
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

const MONTHS_FULL_TR = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

export function formatDateTR(isoDate: string | null | undefined, fullMonth = false): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const [year, month, day] = parts;
  const monthNames = fullMonth ? MONTHS_FULL_TR : MONTHS_TR;
  const monthLabel = monthNames[month - 1] ?? '';
  return `${day} ${monthLabel} ${year}`;
}

export function formatShortDateTR(isoDate: string | null | undefined): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const [, month, day] = parts;
  return `${day} ${MONTHS_FULL_TR[month - 1] ?? ''}`;
}

export function formatDaysRemaining(days: number, status?: SubscriptionStatus): string {
  if (days < 0) {
    if (status === 'trial') return 'Deneme bitti';
    if (status === 'active') return 'Bugün yenileniyor';
    return `${Math.abs(days)} gün geçti`;
  }
  if (days === 0) return 'Bugün yenileniyor';
  if (days === 1) return 'Yarın';
  return `${days} gün kaldı`;
}

export function getCycleLabel(cycle: BillingCycle): string {
  switch (cycle) {
    case 'monthly':
      return 'Aylık';
    case 'yearly':
      return 'Yıllık';
    case 'trial':
      return 'Deneme';
  }
}

export function getCycleShortSuffix(cycle: BillingCycle): string {
  switch (cycle) {
    case 'monthly':
      return '/ ay';
    case 'yearly':
      return '/ yıl';
    case 'trial':
      return '/ deneme';
  }
}

export function getStatusLabel(status: SubscriptionStatus): string {
  switch (status) {
    case 'active':
      return 'Aktif';
    case 'trial':
      return 'Deneme';
    case 'paused':
      return 'Duraklatıldı';
    case 'cancelled':
      return 'İptal Edildi';
  }
}

export function getWorkspaceLabel(type: WorkspaceType): string {
  return type === 'personal' ? 'Şahsi' : 'Kurumsal';
}
