import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { CHAPTERS } from './chapters.js';
import {
  lineX,
  buildPathData,
  LINE_AMPLITUDE_DESKTOP,
  LINE_AMPLITUDE_MOBILE,
  COMET_TRAIL_LENGTH,
} from './storyMath.js';

export interface CentreLineProps {
  totalHeight: number;
  viewportWidth: number;
  viewportHeight?: number;
  chapterHeight: number;
  circleY: number;
  litNodeCount: number;
  isReducedMotion?: boolean;
}

export const CentreLine: React.FC<CentreLineProps> = ({
  totalHeight,
  viewportWidth,
  chapterHeight,
  circleY,
  litNodeCount,
  isReducedMotion = false,
}) => {
  const isDesktop = viewportWidth >= 1024;
  const center = isDesktop ? viewportWidth * 0.5 : 24;
  const amplitude = isDesktop ? LINE_AMPLITUDE_DESKTOP : LINE_AMPLITUDE_MOBILE;
  const wavelength = chapterHeight > 0 ? chapterHeight : 1620;

  // Generate continuous SVG path
  const pathData = buildPathData(totalHeight, center, amplitude, wavelength);

  // Travelling circle coordinates
  const currentCircleY = isReducedMotion ? totalHeight : circleY;
  const currentCircleX = lineX(currentCircleY, center, amplitude, wavelength);

  // Refs for node ripple animations
  const ripple1Refs = useRef<(HTMLSpanElement | null)[]>([]);
  const ripple2Refs = useRef<(HTMLSpanElement | null)[]>([]);
  const prevLitCountRef = useRef(litNodeCount);

  // Trigger one-shot ripples when circle passes a node downward, reset on scroll back up
  useEffect(() => {
    if (isReducedMotion) return;
    const prevLit = prevLitCountRef.current;
    prevLitCountRef.current = litNodeCount;

    // Passed a new node downward
    if (litNodeCount > prevLit) {
      for (let i = prevLit; i < litNodeCount; i++) {
        const r1 = ripple1Refs.current[i];
        const r2 = ripple2Refs.current[i];
        if (r1 && r2) {
          gsap.killTweensOf([r1, r2]);
          gsap.fromTo(
            r1,
            { scale: 1, opacity: 0.65 },
            { scale: 3.2, opacity: 0, duration: 1.1, ease: 'power2.out' }
          );
          gsap.fromTo(
            r2,
            { scale: 1, opacity: 0.45 },
            { scale: 2.6, opacity: 0, duration: 1.1, delay: 0.15, ease: 'power2.out' }
          );
        }
      }
    } else if (litNodeCount < prevLit) {
      // Scrolled back above nodes: reset ripples so they can play again
      for (let i = litNodeCount; i < prevLit; i++) {
        const r1 = ripple1Refs.current[i];
        const r2 = ripple2Refs.current[i];
        if (r1 && r2) {
          gsap.killTweensOf([r1, r2]);
          gsap.set([r1, r2], { scale: 1, opacity: 0 });
        }
      }
    }
  }, [litNodeCount, isReducedMotion]);

  // Node positions at vertical center of each chapter section
  const nodes = CHAPTERS.map((ch, idx) => {
    const y = (idx + 0.5) * chapterHeight;
    const x = lineX(y, center, amplitude, wavelength);
    const isOdd = (idx + 1) % 2 === 1; // 1-indexed: 1, 3, 5, 7
    // Odd chapters: text on left, visual on right -> label faces visual (on the right)
    // Even chapters: text on right, visual on left -> label faces visual (on the left)
    const labelSide = isDesktop ? (isOdd ? 'right' : 'left') : 'right';

    return {
      chapter: ch,
      index: idx,
      x,
      y,
      labelSide,
    };
  });

  // SVG clip path height for revealing primary line down to travelling circle
  const revealClipHeight = isReducedMotion ? totalHeight : Math.max(0, currentCircleY);

  return (
    <div
      data-testid="story-centre-line-container"
      aria-hidden="true"
      className="absolute top-0 bottom-0 left-0 right-0 pointer-events-none z-20"
      style={{ height: `${totalHeight}px` }}
    >
      {/* Full story height SVG */}
      <svg
        className="absolute top-0 left-0 w-full pointer-events-none"
        style={{ height: `${totalHeight}px` }}
      >
        <defs>
          {/* Vertical reveal clip path: uncovers line from y = 0 down to circleY */}
          <clipPath id="story-centre-line-reveal-clip">
            <rect x="0" y="0" width={viewportWidth || '100%'} height={revealClipHeight} />
          </clipPath>

          {/* Comet trail linear gradient */}
          <linearGradient
            id="story-vertical-comet-trail-grad"
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1={Math.max(0, currentCircleY - COMET_TRAIL_LENGTH)}
            x2="0"
            y2={currentCircleY}
          >
            <stop offset="0%" stopColor="var(--theme-accent)" stopOpacity="0" />
            <stop offset="100%" stopColor="var(--theme-accent)" stopOpacity="0.9" />
          </linearGradient>
        </defs>

        {/* Static soft glow stroke beneath curve */}
        <path
          d={pathData}
          stroke="var(--theme-accent)"
          strokeWidth="8"
          fill="none"
          className="opacity-25"
          clipPath="url(#story-centre-line-reveal-clip)"
        />

        {/* Dim dashed base line (contrast >= 3:1 in dark and light) */}
        <path
          d={pathData}
          stroke="var(--theme-border)"
          strokeWidth="2"
          strokeDasharray="6 6"
          fill="none"
          className="opacity-80"
        />

        {/* Bright primary overlay line revealed from top down to travelling circle */}
        <path
          d={pathData}
          stroke="var(--theme-accent)"
          strokeWidth="3"
          strokeDasharray="6 6"
          fill="none"
          clipPath="url(#story-centre-line-reveal-clip)"
          className="drop-shadow-[0_0_8px_var(--glow-primary)]"
        />
      </svg>

      {/* 8 Nodes on the line */}
      {nodes.map((node, idx) => {
        const isLit = isReducedMotion || idx < litNodeCount;
        return (
          <div
            key={node.chapter.id}
            data-testid={`story-node-${idx + 1}`}
            data-chapter-id={node.chapter.id}
            data-lit={isLit ? 'true' : 'false'}
            data-ripple-played={isLit ? 'true' : 'false'}
            data-x={node.x.toFixed(1)}
            data-y={node.y.toFixed(1)}
            className="absolute z-20 pointer-events-none -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
            style={{
              left: `${node.x}px`,
              top: `${node.y}px`,
            }}
          >
            {/* One-shot ripple rings */}
            <span
              ref={(el) => {
                ripple1Refs.current[idx] = el;
              }}
              data-testid={`story-node-ripple-${idx + 1}`}
              className="absolute inset-0 rounded-full border border-[var(--severity-high)] opacity-0 pointer-events-none"
              style={{ width: '20px', height: '20px' }}
            />
            <span
              ref={(el) => {
                ripple2Refs.current[idx] = el;
              }}
              className="absolute inset-0 rounded-full border border-[var(--severity-high)] opacity-0 pointer-events-none"
              style={{ width: '20px', height: '20px' }}
            />

            {/* Node Center Dot */}
            <div
              className={`w-5 h-5 rounded-full border-2 transition-all duration-300 flex items-center justify-center ${
                isLit
                  ? 'bg-forest dark:bg-lime border-forest dark:border-lime shadow-[0_0_14px_var(--glow-primary)] scale-110'
                  : 'bg-theme-surface border-[color-mix(in_srgb,var(--theme-border)_80%,transparent)]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isLit ? 'bg-theme-surface' : 'bg-transparent'
                }`}
              />
            </div>

            {/* Node Label: Facing the visual side */}
            <div
              data-testid={`story-node-label-${idx + 1}`}
              className={`absolute pointer-events-none whitespace-nowrap hidden lg:flex items-center gap-1.5 ${
                node.labelSide === 'right'
                  ? 'left-[26px]'
                  : 'right-[26px] flex-row-reverse text-right'
              }`}
            >
              <span
                className={`font-mono text-xs font-bold tracking-wider transition-colors duration-200 ${
                  isLit ? 'text-forest dark:text-lime' : 'text-theme-text-muted'
                }`}
              >
                {node.chapter.num}
              </span>
              <span className="font-mono text-xs text-theme-text-muted tracking-wide uppercase">
                {node.chapter.name}
              </span>
            </div>
          </div>
        );
      })}

      {/* Travelling circle */}
      {!isReducedMotion && (
        <div
          data-testid="story-travelling-circle"
          aria-hidden="true"
          className="absolute z-30 pointer-events-none will-change-transform -translate-x-1/2 -translate-y-1/2"
          style={{
            left: `${currentCircleX}px`,
            top: `${currentCircleY}px`,
          }}
        >
          <div className="w-[22px] h-[22px] rounded-full bg-forest dark:bg-lime ring-2 ring-theme-surface shadow-[0_0_20px_var(--glow-impact)] flex items-center justify-center">
            <span className="w-2 h-2 rounded-full bg-theme-surface" />
          </div>
        </div>
      )}
    </div>
  );
};

