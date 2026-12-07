import { Minus, Plus, Users } from 'lucide-react';
import {
  formatCurrency,
  getCycleShortSuffix,
  type BillingCycle,
  type Currency,
} from '@loopay/shared';

interface SharedPlanControlProps {
  sharedCount: number;
  onChange: (nextCount: number) => void;
  totalAmount: number;
  currency: Currency;
  billingCycle: BillingCycle;
  compact?: boolean;
}

export function SharedPlanControl({
  sharedCount,
  onChange,
  totalAmount,
  currency,
  billingCycle,
  compact = false,
}: SharedPlanControlProps) {
  const enabled = sharedCount > 1;
  const safeCount = Math.min(20, Math.max(1, sharedCount || 1));
  const shareAmount = (Number.isFinite(totalAmount) ? Math.max(0, totalAmount) : 0) / safeCount;
  const cycleSuffix = getCycleShortSuffix(billingCycle);

  const toggleShared = () => {
    onChange(enabled ? 1 : 2);
  };

  const setClampedCount = (raw: number) => {
    if (Number.isNaN(raw)) return;
    onChange(Math.min(20, Math.max(2, Math.round(raw))));
  };

  return (
    <div
      className={`rounded-xl border border-[#E7E3DA] bg-[#FAF8F4] ${
        compact ? 'px-3 py-2.5' : 'px-3.5 py-3'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#E7E3DA] bg-white text-[#0B5D47]">
            <Users className="h-3.5 w-3.5" />
          </div>
          <div>
            <p className="text-xs font-bold text-[#141413]">Ortak Plan</p>
            <p className="text-[11px] text-[#64625D]">
              Faturayı paylaştığınız kişi sayısına bölün
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Ortak Plan"
          onClick={toggleShared}
          className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
            enabled ? 'bg-[#0B5D47]' : 'bg-[#CFC9BE]'
          }`}
        >
          <span
            className={`h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
              enabled ? 'translate-x-4' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {enabled && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#ECE7DD] pt-2.5">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold text-[#64625D]">Kişi Sayısı</span>
            <div className="inline-flex items-center rounded-lg border border-[#DDD8CE] bg-white">
              <button
                type="button"
                aria-label="Kişi sayısını azalt"
                disabled={safeCount <= 2}
                onClick={() => setClampedCount(safeCount - 1)}
                className="flex h-7 w-7 items-center justify-center text-[#64625D] transition hover:text-[#141413] disabled:opacity-40"
              >
                <Minus className="h-3 w-3" />
              </button>
              <input
                type="number"
                min={2}
                max={20}
                value={safeCount}
                onChange={(e) => setClampedCount(Number(e.target.value))}
                aria-label="Kişi Sayısı"
                className="tabular-nums h-7 w-10 border-x border-[#ECE7DD] bg-transparent text-center text-xs font-bold text-[#141413] outline-none"
              />
              <button
                type="button"
                aria-label="Kişi sayısını artır"
                disabled={safeCount >= 20}
                onClick={() => setClampedCount(safeCount + 1)}
                className="flex h-7 w-7 items-center justify-center text-[#64625D] transition hover:text-[#141413] disabled:opacity-40"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
          </div>

          <p className="tabular-nums text-xs font-semibold text-[#64625D]">
            Kişi başı:{' '}
            <span className="font-extrabold text-[#0B5D47]">
              {formatCurrency(shareAmount, currency)}
            </span>{' '}
            {cycleSuffix}
          </p>
        </div>
      )}
    </div>
  );
}
