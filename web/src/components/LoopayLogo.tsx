export function LoopayLogo({
  size = 36,
  showWordmark = true,
  compact = false,
  inverted = false,
  variant = 'emerald',
}: {
  size?: number;
  showWordmark?: boolean;
  compact?: boolean;
  inverted?: boolean;
  variant?: 'default' | 'emerald';
}) {
  const isEmerald = variant === 'emerald' || variant === 'default';
  const stopAStart = isEmerald ? '#0B5D47' : '#0B5D47';
  const stopAMid = '#127A5E';
  const stopAEnd = '#10B981';
  const stopBStart = '#10B981';
  const stopBEnd = '#084736';
  const haloFill = '#EAF3F0';
  const haloOpacity = inverted ? '0.2' : '0.9';
  const arrowAStroke = '#0B5D47';
  const arrowBStroke = inverted ? '#F7F5F0' : '#084736';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="loopayGradA" x1="4" y1="6" x2="36" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={stopAStart} />
            <stop offset="55%" stopColor={stopAMid} />
            <stop offset="100%" stopColor={stopAEnd} />
          </linearGradient>
          <linearGradient id="loopayGradB" x1="36" y1="8" x2="6" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={stopBStart} />
            <stop offset="100%" stopColor={stopBEnd} />
          </linearGradient>
        </defs>
        <circle cx="20" cy="20" r="18" fill={haloFill} fillOpacity={haloOpacity} />
        <path
          d="M12.5 23.5C9.5 20.5 9.8 15.2 13.4 12.6C17.2 9.8 22.8 10.6 25.4 14.5L22.2 16.7C20.7 14.5 17.6 14 15.5 15.6C13.6 17 13.4 19.7 15 21.3L12.5 23.5Z"
          fill="url(#loopayGradA)"
        />
        <path
          d="M27.5 16.5C30.5 19.5 30.2 24.8 26.6 27.4C22.8 30.2 17.2 29.4 14.6 25.5L17.8 23.3C19.3 25.5 22.4 26 24.5 24.4C26.4 23 26.6 20.3 25 18.7L27.5 16.5Z"
          fill="url(#loopayGradB)"
        />
        <path
          d="M19.5 10.5L26.2 11.4L24.7 17.8"
          stroke={arrowAStroke}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M20.5 29.5L13.8 28.6L15.3 22.2"
          stroke={arrowBStroke}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {showWordmark && (
        <div className="flex flex-col leading-none">
          <span
            className={`font-extrabold tracking-tight ${
              inverted ? 'text-[#F7F5F0]' : 'text-[#141413]'
            } ${compact ? 'text-lg' : 'text-xl'}`}
          >
            LOOPAY
          </span>
          {!compact && (
            <span
              className={`text-[10px] font-semibold tracking-wider ${
                inverted ? 'text-[#CBE0D8]' : 'text-[#0B5D47]'
              }`}
            >
              LOOP + PAY
            </span>
          )}
        </div>
      )}
    </div>
  );
}
