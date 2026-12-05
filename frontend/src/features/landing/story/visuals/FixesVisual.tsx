import React from 'react';
import { GitPullRequest, Check, X, ShieldAlert, FileCode } from 'lucide-react';
import { SAMPLE_SCAN } from '../sampleScan.js';
import { SampleDataTag } from '../../../../components/ui/SampleDataTag.js';
import { mapProgress } from '../storyMath.js';

export interface VisualProps {
  progress?: number;
  isReducedMotion?: boolean;
}

export const FixesVisual: React.FC<VisualProps> = ({
  progress = 1,
  isReducedMotion = false,
}) => {
  const fixes = SAMPLE_SCAN.fixes;
  const proposedFix = fixes.find((f) => f.status === 'proposed') || fixes[0];
  const manualFix = fixes.find((f) => f.status === 'no automatic fix') || fixes[2];

  // Scrubbed effect progress mapped from q in [0.2, 0.9]
  const q = isReducedMotion ? 1 : progress;
  const effectProgress = mapProgress(q, 0.2, 0.9);

  // Derive exact diff lines from proposed fix
  const diffRaw = proposedFix.diff || proposedFix.diff_text || '';
  const diffLines = diffRaw
    .split('\n')
    .filter((l) => l.startsWith(' ') || l.startsWith('+') || (l.startsWith('-') && !l.startsWith('---')))
    .map((l) => ({
      marker: l[0],
      text: l.slice(1),
    }));

  // Diff lines reveal one by one
  const visibleDiffLineCount = isReducedMotion
    ? diffLines.length
    : Math.floor(mapProgress(effectProgress, 0.1, 0.7) * diffLines.length) + 1;

  // Buttons slide up
  const btnProg = mapProgress(effectProgress, 0.45, 0.85);
  const btnTranslateY = isReducedMotion ? 0 : (1 - btnProg) * 20;
  const btnOpacity = isReducedMotion ? 1 : Math.min(1, btnProg * 1.5);

  return (
    <div
      data-testid="visual-fixes"
      data-progress={progress.toFixed(2)}
      className="w-full h-full flex flex-col justify-between p-2 sm:p-4 bg-transparent border-0 relative overflow-visible select-none pointer-events-none"
      style={{ minHeight: '380px' }}
    >
      {/* Top Header */}
      <div className="flex items-center justify-between pb-3 border-b border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] z-10">
        <div className="flex items-center gap-2">
          <GitPullRequest className="w-4 h-4 text-forest dark:text-lime" aria-hidden="true" />
          <span className="font-mono text-[13px] sm:text-[14px] font-semibold text-theme-text tracking-wide">
            demo-erp-sample / proposed-fixes
          </span>
        </div>
        <SampleDataTag size="sm" className="sm:text-[13px]" />
      </div>

      {/* Center Content: Two Cards */}
      <div className="flex flex-col gap-3 my-3 min-h-0 justify-center z-10">
        {/* Card 1: Real Proposed Diff */}
        <div
          data-testid="fixes-diff-card"
          className="vis-fixes-diff flex flex-col rounded-xl border border-theme-border bg-theme-surface p-3 sm:p-4 shadow-sm"
        >
          <div className="flex items-center justify-between pb-2.5 mb-2 border-b border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)]">
            <div className="flex items-center gap-2">
              <FileCode className="w-4 h-4 text-forest dark:text-lime" aria-hidden="true" />
              <span className="font-mono text-[13px] sm:text-[14px] font-bold text-theme-text">
                {proposedFix.file}
              </span>
              <span className="font-mono text-[13px] sm:text-[14px] text-theme-text-muted">
                (status: {proposedFix.status})
              </span>
            </div>

            {/* Non-interactive action buttons sliding up */}
            <div
              className="flex items-center gap-2 pointer-events-none transition-transform duration-200"
              style={{
                transform: `translate3d(0, ${btnTranslateY.toFixed(1)}px, 0)`,
                opacity: btnOpacity.toFixed(2),
              }}
            >
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-md text-[13px] sm:text-[14px] font-mono font-semibold bg-[color-mix(in_srgb,var(--theme-accent)_15%,transparent)] text-forest dark:text-lime border border-[color-mix(in_srgb,var(--theme-accent)_30%,transparent)] shadow-xs">
                <Check className="w-3.5 h-3.5" aria-hidden="true" /> Approve
              </span>
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-md text-[13px] sm:text-[14px] font-mono font-semibold bg-theme-bg text-theme-text-muted border border-theme-border shadow-xs">
                <X className="w-3.5 h-3.5" aria-hidden="true" /> Reject
              </span>
            </div>
          </div>

          {/* Diff View */}
          <div data-testid="fixes-diff-container" className="font-mono text-[13px] sm:text-[14px] rounded-lg p-3 bg-theme-bg border border-theme-border flex flex-col gap-1.5 overflow-x-auto">
            <div data-testid="fixes-diff-hunk" className="text-theme-text-muted select-none text-[13px] sm:text-[14px]">
              @@ -1,1 +1,2 @@
            </div>
            {diffLines.map((line, idx) => {
              const isVisible = isReducedMotion || idx < visibleDiffLineCount;
              const isAdded = line.marker === '+';
              const isRemoved = line.marker === '-';
              return (
                <div
                  key={idx}
                  data-testid="fixes-diff-line"
                  data-marker={line.marker}
                  className={`flex items-center gap-2 px-2 py-0.5 rounded font-mono text-[13px] sm:text-[14px] transition-opacity duration-200 ${
                    isVisible ? 'opacity-100' : 'opacity-0'
                  } ${
                    isAdded
                      ? 'text-diff-add-text bg-diff-add-bg font-semibold'
                      : isRemoved
                      ? 'text-diff-del-text bg-diff-del-bg font-semibold'
                      : 'text-theme-text-muted'
                  }`}
                >
                  <span data-testid="fixes-diff-line-marker" className="select-none font-bold w-3 text-center">
                    {line.marker === ' ' ? '\u00A0' : line.marker}
                  </span>
                  <span data-testid="fixes-diff-line-text">{line.text}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Card 2: No Automatic Fix (Manual Action Required) */}
        <div
          data-testid="fixes-manual-card"
          className="vis-fixes-manual flex items-center justify-between p-3 sm:p-4 rounded-xl border border-theme-border bg-theme-surface shadow-sm"
        >
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-4 h-4 text-[var(--severity-high)] flex-shrink-0" aria-hidden="true" />
            <div className="flex flex-col">
              <span className="font-mono text-[13px] sm:text-[14px] font-bold text-theme-text">
                {manualFix.file}
              </span>
              <span className="font-mono text-[13px] sm:text-[14px] text-theme-text-muted">
                {manualFix.explanation || 'No project file matching "feeService" exists.'}
              </span>
            </div>
          </div>

          <span className="font-mono text-[13px] sm:text-[14px] px-3 py-1 rounded border border-theme-border bg-theme-bg text-theme-text-muted font-medium flex-shrink-0">
            No automatic fix
          </span>
        </div>
      </div>

      {/* Bottom Approval Notice */}
      <div
        data-testid="fixes-approval-notice"
        className="flex items-center justify-between pt-3 border-t border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] z-10"
      >
        <span className="font-mono text-[13px] sm:text-[14px] font-bold text-theme-text">
          Nothing is applied until you approve.
        </span>
        <span className="font-mono text-[13px] sm:text-[14px] text-theme-text-muted">
          Git branch & patches preserved
        </span>
      </div>
    </div>
  );
};
