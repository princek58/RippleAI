import React from 'react';
import { AlertCircle, AlertTriangle, Info, ShieldAlert } from 'lucide-react';
import { SAMPLE_SCAN } from '../sampleScan.js';
import { SampleDataTag } from '../../../../components/ui/SampleDataTag.js';
import { mapProgress } from '../storyMath.js';

export interface VisualProps {
  progress?: number;
  isReducedMotion?: boolean;
}

export const ChecksVisual: React.FC<VisualProps> = ({
  progress = 1,
  isReducedMotion = false,
}) => {
  const findings = SAMPLE_SCAN.findings;
  // Display top 4 findings
  const displayedFindings = findings.slice(0, 4);
  const remainingCount = findings.length - displayedFindings.length; // + 5 more

  // Scrubbed effect progress mapped from q in [0.2, 0.9]
  const q = isReducedMotion ? 1 : progress;
  const effectProgress = mapProgress(q, 0.2, 0.9);

  const getSeverityColor = (sev: string) => {
    switch (sev) {
      case 'high':
        return 'var(--severity-high)';
      case 'medium':
        return 'var(--severity-medium)';
      default:
        return 'var(--severity-low)';
    }
  };

  const getSeverityIcon = (sev: string) => {
    switch (sev) {
      case 'high':
        return <ShieldAlert className="w-4 h-4 text-[var(--severity-high)]" aria-hidden="true" />;
      case 'medium':
        return <AlertTriangle className="w-4 h-4 text-[var(--severity-medium)]" aria-hidden="true" />;
      default:
        return <Info className="w-4 h-4 text-[var(--severity-low)]" aria-hidden="true" />;
    }
  };

  return (
    <div
      data-testid="visual-checks"
      data-progress={progress.toFixed(2)}
      className="w-full h-full flex flex-col justify-between p-2 sm:p-4 bg-transparent border-0 relative overflow-visible select-none pointer-events-none"
      style={{ minHeight: '380px' }}
    >
      {/* Top Header */}
      <div className="flex items-center justify-between pb-3 border-b border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] z-10">
        <div className="flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-[var(--severity-high)]" aria-hidden="true" />
          <span className="font-mono text-[13px] sm:text-[14px] font-semibold text-theme-text tracking-wide">
            demo-erp-sample / checks
          </span>
          <span className="font-mono text-[13px] sm:text-[14px] text-theme-text-muted">
            ({findings.length} findings)
          </span>
        </div>
        <SampleDataTag size="sm" className="sm:text-[13px]" />
      </div>

      {/* 4 Real Finding Cards sliding in alternately */}
      <div className="flex flex-col gap-2.5 my-3 min-h-0 justify-center z-10">
        {displayedFindings.map((f, idx) => {
          const isExpanded = idx === 0;
          const sevColor = getSeverityColor(f.severity);

          // Card slide in thresholds
          // idx 0: starts at 0.05
          // idx 1: starts at 0.25
          // idx 2: starts at 0.45
          // idx 3: starts at 0.65
          const cardThreshold = 0.05 + idx * 0.2;
          const cardProg = mapProgress(effectProgress, cardThreshold, cardThreshold + 0.25);
          const offset = isReducedMotion ? 0 : (1 - cardProg) * 16;
          const opacity = isReducedMotion ? 1 : Math.min(1, cardProg * 1.5);

          return (
            <div
              key={f.id}
              data-testid="checks-finding-card"
              className={`vis-checks-card flex flex-col p-3 rounded-xl border transition-all duration-200 ${
                isExpanded
                  ? 'border-[var(--severity-high)] bg-theme-surface shadow-sm'
                  : 'border-theme-border bg-[color-mix(in_srgb,var(--theme-surface)_80%,transparent)]'
              }`}
              style={{
                transform: `translate3d(0, ${offset.toFixed(1)}px, 0)`,
                opacity: opacity.toFixed(2),
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {getSeverityIcon(f.severity)}
                  <span
                    className="font-mono text-[13px] sm:text-[14px] font-bold uppercase tracking-wider flex-shrink-0"
                    style={{ color: sevColor }}
                  >
                    {f.severity}
                  </span>
                  <span className="font-mono text-[13px] sm:text-[14px] font-medium text-theme-text truncate">
                    {f.title}
                  </span>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0">
                  <span className="hidden sm:inline-block font-mono text-[13px] sm:text-[14px] text-theme-text-muted">
                    {f.confidence}
                  </span>
                  <span
                    data-testid="checks-verification-pill"
                    className="font-mono text-[13px] sm:text-[14px] px-2.5 py-0.5 rounded-full border border-theme-border text-theme-text-muted bg-theme-surface"
                  >
                    verification: {f.verification}
                  </span>
                </div>
              </div>

              {/* Expanded Evidence Line for first card */}
              {isExpanded && f.evidenceLine && (
                <div className="mt-2.5 pt-2 border-t border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] flex items-center justify-between text-[13px] sm:text-[14px] font-mono">
                  <span className="text-theme-text-muted truncate">
                    File: <span className="text-theme-text font-medium">{f.file}</span>
                  </span>
                  <span className="text-[var(--severity-high)] bg-[color-mix(in_srgb,var(--severity-high)_12%,transparent)] px-2 py-0.5 rounded border border-[color-mix(in_srgb,var(--severity-high)_40%,transparent)] font-medium truncate max-w-[280px]">
                    {f.evidenceLine}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Summary Row */}
      <div
        data-testid="checks-summary-row"
        className="flex items-center justify-between pt-3 border-t border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] z-10"
      >
        <span className="font-mono text-[13px] sm:text-[14px] font-bold text-theme-text bg-theme-surface px-2.5 py-1 rounded-md border border-theme-border">
          + {remainingCount} more findings in sample
        </span>
        <span className="font-mono text-[13px] sm:text-[14px] text-theme-text-muted">
          All checked locally before export
        </span>
      </div>
    </div>
  );
};
