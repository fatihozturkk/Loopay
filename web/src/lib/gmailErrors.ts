import { LoopayApiError } from '@loopay/shared';

export const GMAIL_RATE_LIMIT_MESSAGE =
  'Gmail tarama hız sınırına takıldı, 1 dakika sonra tekrar deneyin.';

export const GMAIL_PERMISSION_MISSING_MESSAGE =
  'Gmail okuma izni eksik. Aboneliklerinizi tarayabilmek için Gmail okuma izni vermeniz gerekiyor.';

export const GMAIL_CONSENT_CHECKBOX_HINT =
  'Açılacak Google ekranında e-posta okuma kutucuğunu işaretlemeyi unutmayın.';

const RATE_LIMIT_MARKERS = [
  'ratelimitexceeded',
  'userratelimitexceeded',
  'quotaexceeded',
  'quota exceeded',
  'total query cost',
  'too many requests',
  'hız sınırına',
];

const PERMISSION_MISSING_MARKERS = [
  'gmail okuma izni eksik',
  'gmail.readonly',
  'insufficient',
  'missing gmail',
  'scope',
  'erişimi reddedildi',
  'gmail_scope_missing',
];

export function isGmailPermissionError(err: unknown): boolean {
  if (err instanceof LoopayApiError && err.status === 403) {
    return true;
  }
  const rawMessage = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const lower = rawMessage.toLowerCase();
  return PERMISSION_MISSING_MARKERS.some((marker) => lower.includes(marker));
}

export function formatGmailScanError(err: unknown, fallback: string): string {
  if (err instanceof LoopayApiError && err.status === 429) {
    return GMAIL_RATE_LIMIT_MESSAGE;
  }

  const rawMessage = err instanceof Error ? err.message : '';
  const lower = rawMessage.toLowerCase();
  if (RATE_LIMIT_MARKERS.some((marker) => lower.includes(marker))) {
    return GMAIL_RATE_LIMIT_MESSAGE;
  }

  if (isGmailPermissionError(err)) {
    return GMAIL_PERMISSION_MISSING_MESSAGE;
  }

  return rawMessage || fallback;
}
