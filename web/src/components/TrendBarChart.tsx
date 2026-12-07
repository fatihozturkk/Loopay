import { formatTry, type MonthlyTrendPoint } from '@loopay/shared';

export function TrendBarChart({ points }: { points: MonthlyTrendPoint[] }) {
  const maxVal = Math.max(...points.map((p) => p.total_try), 1);

  return (
    <div className="relative mt-2 pt-8">
      {/* Subtle warm horizontal gridlines */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-8 bottom-6 flex flex-col justify-between"
      >
        <div className="border-b border-dashed border-[#EFECE6]" />
        <div className="border-b border-dashed border-[#EFECE6]" />
        <div className="border-b border-dashed border-[#EFECE6]" />
      </div>

      <div className="relative flex h-48 items-end justify-between gap-1.5 sm:gap-3">
        {points.map((point) => {
          const heightPct = Math.max(10, Math.round((point.total_try / maxVal) * 100));
          return (
            <div key={point.month_key} className="group flex flex-1 flex-col items-center gap-2">
              <div className="relative flex h-40 w-full items-end justify-center">
                {point.is_current ? (
                  <span className="tabular-nums absolute right-0 -top-7 whitespace-nowrap rounded-lg border border-[#E7E3DA] bg-white px-1.5 py-0.5 text-[10px] font-bold text-[#141413] shadow-[0_4px_12px_rgba(20,20,19,0.08)] sm:right-auto sm:px-2 sm:text-[11px]">
                    {formatTry(point.total_try)}
                  </span>
                ) : (
                  <span className="tabular-nums pointer-events-none absolute -top-7 whitespace-nowrap rounded-lg border border-[#E7E3DA] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#141413] opacity-0 shadow-elevated transition-opacity group-hover:opacity-100">
                    {formatTry(point.total_try)}
                  </span>
                )}
                <div
                  className={`w-full max-w-[42px] rounded-t-xl transition-all duration-300 ${
                    point.is_current
                      ? 'bg-[#0B5D47] shadow-sm hover:bg-[#084736]'
                      : 'bg-[#CBE0D8] group-hover:bg-[#4A8B76]'
                  }`}
                  style={{ height: `${heightPct}%` }}
                />
              </div>
              <span
                className={`text-xs ${
                  point.is_current
                    ? 'font-bold text-[#0B5D47]'
                    : 'font-semibold text-[#64625D]'
                }`}
              >
                {point.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
