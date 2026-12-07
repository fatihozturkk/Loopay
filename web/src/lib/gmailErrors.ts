import { LoopayApiError } from '@loopay/shared';

export const GMAIL_RATE_LIMIT_MESSAGE =
  'Gmail tarama hız sınırına takıldı, 1 dakika sonra tekrar deneyin.';

const RATE_LIMIT_MARKERS = [
  'ratelimitexceeded',
  'userratelimitexceeded',
  'quotaexceeded',
  'quota exceeded',
  'total query cost',
  'too many requests',
  'hız sınırına',
];

export function formatGmailScanError(err: unknown, fallback: string): string {
  if (err instanceof LoopayApiError && err.status === 429) {
    return GMAIL_RATE_LIMIT_MESSAGE;
  }

  const rawMessage = err instanceof Error ? err.message : '';
  const lower = rawMessage.toLowerCase();
  if (RATE_LIMIT_MARKERS.some((marker) => lower.includes(marker))) {
    return GMAIL_RATE_LIMIT_MESSAGE;
  }

  return rawMessage || fallback;
}
