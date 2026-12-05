import React from 'react';
import { ShieldCheck, EyeOff, Globe, Lock, CheckCircle2, ShieldAlert } from 'lucide-react';
import { IllustrationTag } from './IllustrationTag.js';
import { mapProgress } from '../storyMath.js';

export interface VisualProps {
  progress?: number;
  isReducedMotion?: boolean;
}

export const SafetyVisual: React.FC<VisualProps> = ({
  progress = 1,
  isReducedMotion = false,
}) => {
  // Scrubbed effect progress mapped from q in [0.2, 0.9]
  const q = isReducedMotion ? 1 : progress;
  const effectProgress = mapProgress(q, 0.2, 0.9);

  // 3 panels rise in sequence
  const p1Prog = mapProgress(effectProgress, 0.05, 0.35);
  const p1Y = isReducedMotion ? 0 : (1 - p1Prog) * 30;
  const p1Opacity = isReducedMotion ? 1 : Math.min(1, p1Prog * 1.5);

  const p2Prog = mapProgress(effectProgress, 0.3, 0.6);
  const p2Y = isReducedMotion ? 0 : (1 - p2Prog) * 30;
  const p2Opacity = isReducedMotion ? 1 : Math.min(1, p2Prog * 1.5);

  const p3Prog = mapProgress(effectProgress, 0.55, 0.85);
  const p3Y = isReducedMotion ? 0 : (1 - p3Prog) * 30;
  const p3Opacity = isReducedMotion ? 1 : Math.min(1, p3Prog * 1.5);

  return (
    <div
      data-testid="visual-safety"
      data-progress={progress.toFixed(2)}
      className="w-full h-full flex flex-col justify-between p-2 sm:p-4 bg-transparent border-0 relative overflow-visible select-none pointer-events-none"
      style={{ minHeight: '380px' }}
    >
      {/* Top Header */}
      <div className="flex items-center justify-between pb-3 border-b border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] z-10">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-forest dark:text-lime" aria-hidden="true" />
          <span className="font-mono text-[13px] sm:text-[14px] font-semibold text-theme-text tracking-wide">
            security & privacy architecture
          </span>
        </div>
        <IllustrationTag size="sm" className="sm:text-[13px]" />
      </div>

      {/* 3 Compact Panels */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 my-3 min-h-0 justify-center z-10">
        {/* Panel 1: Read, not run */}
        <div
          data-testid="safety-panel"
          className="vis-safety-panel flex flex-col justify-between p-4 rounded-xl border border-theme-border bg-theme-surface shadow-sm transition-transform duration-200"
          style={{
            transform: `translate3d(0, ${p1Y.toFixed(1)}px, 0)`,
            opacity: p1Opacity.toFixed(2),
          }}
        >
          <div className="flex items-center gap-2 mb-2">
            <EyeOff className="w-4 h-4 text-forest dark:text-lime" aria-hidden="true" />
            <span className="font-mono text-[13px] sm:text-[14px] font-bold text-theme-text">
              Read, not run
            </span>
          </div>
          <p className="text-theme-text-muted text-[13px] sm:text-[14px] leading-relaxed">
            The code is parsed, never executed. Static AST analysis inspects project files with zero runtime execution.
          </p>
          <div className="mt-3 pt-2.5 border-t border-[color-mix(in_srgb,var(--theme-border)_50%,transparent)] flex items-center gap-1.5 text-forest dark:text-lime text-[13px] sm:text-[14px] font-mono font-medium">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Zero execution
          </div>
        </div>

        {/* Panel 2: Public repos only */}
        <div
          data-testid="safety-panel"
          className="vis-safety-panel flex flex-col justify-between p-4 rounded-xl border border-theme-border bg-theme-surface shadow-sm transition-transform duration-200"
          style={{
            transform: `translate3d(0, ${p2Y.toFixed(1)}px, 0)`,
            opacity: p2Opacity.toFixed(2),
          }}
        >
          <div className="flex items-center gap-2 mb-2">
            <Globe className="w-4 h-4 text-forest dark:text-lime" aria-hidden="true" />
            <span className="font-mono text-[13px] sm:text-[14px] font-bold text-theme-text">
              Public repos only
            </span>
          </div>
          <p className="text-theme-text-muted text-[13px] sm:text-[14px] leading-relaxed">
            Intended for public repositories. You retain full control over where code summaries and metadata are sent.
          </p>
          <div className="mt-3 pt-2.5 border-t border-[color-mix(in_srgb,var(--theme-border)_50%,transparent)] flex items-center gap-1.5 text-forest dark:text-lime text-[13px] sm:text-[14px] font-mono font-medium">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Public code focus
          </div>
        </div>

        {/* Panel 3: Secret-like lines */}
        <div
          data-testid="safety-panel"
          className="vis-safety-panel flex flex-col justify-between p-4 rounded-xl border border-theme-border bg-theme-surface shadow-sm transition-transform duration-200"
          style={{
            transform: `translate3d(0, ${p3Y.toFixed(1)}px, 0)`,
            opacity: p3Opacity.toFixed(2),
          }}
        >
          <div className="flex items-center gap-2 mb-2">
            <ShieldAlert className="w-4 h-4 text-[var(--severity-high)]" aria-hidden="true" />
            <span className="font-mono text-[13px] sm:text-[14px] font-bold text-theme-text">
              Secret-like lines
            </span>
          </div>
          <p className="text-theme-text-muted text-[13px] sm:text-[14px] leading-relaxed">
            If any secret-like line is found, the entire snippet is dropped, never partially redacted.
          </p>
          <div
            data-testid="safety-withheld-card"
            className="mt-3 p-2.5 rounded bg-theme-bg border border-theme-border flex items-center gap-2 font-mono text-[13px] sm:text-[14px] text-theme-text"
          >
            <Lock className="w-3.5 h-3.5 text-[var(--severity-high)] flex-shrink-0" aria-hidden="true" />
            <span className="leading-tight font-medium text-theme-text">
              Snippet withheld: a secret-like line was found
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Keys Line */}
      <div
        data-testid="safety-keys-line"
        className="flex items-center justify-between pt-3 border-t border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] z-10"
      >
        <span className="font-mono text-[13px] sm:text-[14px] font-bold text-theme-text flex items-center gap-2">
          <Lock className="w-3.5 h-3.5 text-forest dark:text-lime" aria-hidden="true" />
          Keys stay on the server.
        </span>
        <span className="font-mono text-[13px] sm:text-[14px] text-theme-text-muted">
          Server-side environment variables only
        </span>
      </div>
    </div>
  );
};
