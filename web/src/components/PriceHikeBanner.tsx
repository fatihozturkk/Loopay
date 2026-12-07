import { useState } from 'react';
import { ArrowRight, TrendingUp, X } from 'lucide-react';
import { formatTry } from '@loopay/shared';

export function PriceHikeBanner({
  count,
  totalAnnualImpactTry,
  onViewDetails,
}: {
  count: number;
  totalAnnualImpactTry: number;
  onViewDetails?: () => void;
}) {
  const [dismissed, setDismissed] = useState(false);

  if (count <= 0 || dismissed) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#F6CFC8] bg-[#FDF0ED] px-4 py-3.5 shadow-card">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#F6CFC8] bg-white text-[#D94832]">
          <TrendingUp className="h-4 w-4" />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#141413]">
          <span className="rounded-full bg-[#D94832] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
            Zam Dedektörü
          </span>
          <span>
            <span className="tabular-nums font-bold">{count}</span> aboneliğinizde fiyat artışı tespit
            edildi{' '}
            <span className="tabular-nums font-bold text-[#D94832]">
              (+{formatTry(totalAnnualImpactTry)} / yıl ek yük)
            </span>
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {onViewDetails && (
          <button
            type="button"
            onClick={onViewDetails}
            className="inline-flex items-center gap-1 rounded-xl border border-[#F6CFC8] bg-white px-3 py-1.5 text-xs font-bold text-[#141413] transition hover:bg-[#FAF8F4]"
          >
            Detayları Gör
            <ArrowRight className="h-3.5 w-3.5 text-[#D94832]" />
          </button>
        )}
        <button
          type="button"
          aria-label="Uyarıyı kapat"
          onClick={() => setDismissed(true)}
          className="rounded-lg p-1.5 text-[#96928A] transition hover:bg-white/80 hover:text-[#141413]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
