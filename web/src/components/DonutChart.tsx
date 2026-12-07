import { formatTry } from '@loopay/shared';

export interface DonutSlice {
  label: string;
  value: number;
  percentage: number;
  color: string;
}

export function DonutChart({
  slices,
  centerValue,
  centerLabel,
}: {
  slices: DonutSlice[];
  centerValue: string;
  centerLabel: string;
}) {
  const total = slices.reduce((acc, s) => acc + Math.max(0, s.value), 0);
  const radius = 64;
  const strokeWidth = 22;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;

  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row">
      <div className="relative flex h-44 w-44 shrink-0 items-center justify-center">
        <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90">
          <circle
            cx="90"
            cy="90"
            r={radius}
            fill="transparent"
            stroke="#EFECE6"
            strokeWidth={strokeWidth}
          />
          {total > 0 &&
            slices.map((slice) => {
              const fraction = slice.value / total;
              const dashLength = fraction * circumference;
              const dashArray = `${dashLength} ${circumference - dashLength}`;
              const dashOffset = -cumulativeOffset;
              cumulativeOffset += dashLength;
              return (
                <circle
                  key={slice.label}
                  cx="90"
                  cy="90"
                  r={radius}
                  fill="transparent"
                  stroke={slice.color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={dashArray}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="butt"
                />
              );
            })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="tabular-nums text-lg font-extrabold tracking-tight text-[#141413]">
            {centerValue}
          </span>
          <span className="text-[11px] font-medium text-[#64625D]">
            {centerLabel}
          </span>
        </div>
      </div>

      <div className="w-full flex-1 space-y-2.5">
        {slices.length === 0 ? (
          <p className="text-sm text-[#64625D]">Henüz aktif harcama verisi yok.</p>
        ) : (
          slices.map((slice) => (
            <div key={slice.label} className="flex items-center justify-between gap-2 text-sm">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: slice.color }}
                />
                <span className="truncate font-medium text-[#141413]">
                  {slice.label}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2.5">
                <span className="tabular-nums text-xs text-[#64625D]">
                  {formatTry(slice.value)}
                </span>
                <span className="tabular-nums w-11 text-right font-semibold text-[#141413]">
                  %{slice.percentage.toFixed(0)}
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
