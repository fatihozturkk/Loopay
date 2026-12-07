import { Sparkles, ArrowUpRight } from 'lucide-react';
import type { Workspace } from '@loopay/shared';

export function AdBanner({
  workspace,
  variant = 'sidebar',
}: {
  workspace: Workspace | null;
  variant?: 'sidebar' | 'inline';
}) {
  if (!workspace || !workspace.ads_enabled || workspace.ad_tier_mode === 'none') {
    return null;
  }

  if (workspace.ad_tier_mode === 'minimal') {
    return (
      <div className="rounded-xl border border-[#E7E3DA] bg-[#FAF8F4] px-3 py-2 text-[11px] text-[#64625D]">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-[#141413]">
            Sponsorlu • Sanal Kart ile Abonelik Limiti
          </span>
          <span className="rounded bg-[#F4F1EA] px-1.5 py-0.5 text-[10px] font-semibold text-[#64625D]">
            İlan
          </span>
        </div>
      </div>
    );
  }

  if (variant === 'inline') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E7E3DA] bg-white px-4 py-3 shadow-card">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#CBE0D8] bg-[#EAF3F0] text-[#0B5D47]">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-semibold text-[#141413]">
              Loopay Ücretsiz Sürüm • Partner Önerisi
            </p>
            <p className="text-xs text-[#64625D]">
              Tek kullanımlık sanal kartlar ile deneme süresi bitiminde sürpriz çekimleri önleyin.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-lg border border-[#E7E3DA] bg-[#FAF8F4] px-2.5 py-1 text-[11px] font-semibold text-[#64625D]">
          Sponsorlu <ArrowUpRight className="h-3 w-3" />
        </span>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-[#E7E3DA] bg-white p-3.5 shadow-card">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#0B5D47]">
          <Sparkles className="h-3 w-3" /> Partner
        </span>
        <span className="rounded-full bg-[#F4F1EA] px-1.5 py-0.5 text-[9px] font-semibold text-[#64625D]">
          Reklam
        </span>
      </div>
      <p className="text-xs font-semibold text-[#141413]">
        Abonelik Bütçe Koruyucu
      </p>
      <p className="mt-1 text-[11px] leading-relaxed text-[#64625D]">
        Loopay ilk 100 kullanıcı için tamamen ücretsizdir. Kurumsal modda reklamlar gizlenir.
      </p>
    </div>
  );
}
