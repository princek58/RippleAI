import React from 'react';

export interface ChapterNumeralProps {
  numeral: string;
  side: 'text-left' | 'text-right';
  progress?: number;
  isReducedMotion?: boolean;
}

export const ChapterNumeral: React.FC<ChapterNumeralProps> = ({
  numeral,
  side,
  progress = 0,
  isReducedMotion = false,
}) => {
  // Subtle translateY parallax (~8% over q in normal motion; static in reduced motion)
  const translateY = isReducedMotion ? 0 : (progress - 0.5) * 32;

  return (
    <div
      data-testid="chapter-numeral"
      data-numeral={numeral}
      aria-hidden="true"
      className={`pointer-events-none select-none absolute z-0 top-[6vh] lg:top-[8vh] ${
        side === 'text-left'
          ? 'left-[2vw] lg:left-[4vw]'
          : 'right-[2vw] lg:right-[4vw] text-right'
      }`}
      style={{
        transform: `translate3d(0, ${translateY.toFixed(1)}px, 0)`,
      }}
    >
      <span
        className="font-heading font-extrabold tracking-tight select-none block"
        style={{
          fontSize: 'clamp(120px, 22vw, 340px)',
          lineHeight: 0.85,
          color: 'transparent',
          WebkitTextStroke: '1.5px color-mix(in srgb, var(--theme-text-muted) 35%, transparent)',
        }}
      >
        {numeral}
      </span>
    </div>
  );
};

