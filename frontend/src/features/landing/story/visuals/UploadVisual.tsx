import React from 'react';
import { Archive, CheckCircle2, Github } from 'lucide-react';
import { SAMPLE_SCAN } from '../sampleScan.js';
import { SampleDataTag } from '../../../../components/ui/SampleDataTag.js';
import { mapProgress } from '../storyMath.js';

export interface VisualProps {
  progress?: number;
  isReducedMotion?: boolean;
}

export const UploadVisual: React.FC<VisualProps> = ({
  progress = 1,
  isReducedMotion = false,
}) => {
  const fileCount = SAMPLE_SCAN.totals.files; // 17 real files

  // Scrubbed effect progress mapped from q in [0.2, 0.9]
  const q = isReducedMotion ? 1 : progress;
  const effectProgress = mapProgress(q, 0.2, 0.9);

  // Sub-stages:
  // 1. Chip travels across into drop zone (0..0.4)
  const chipProg = mapProgress(effectProgress, 0, 0.4);
  const chipTranslateX = (1 - chipProg) * -80;
  const chipOpacity = Math.min(1, chipProg * 2.5);

  // 2. Progress bar fills (0.35..0.7)
  const barProg = mapProgress(effectProgress, 0.35, 0.7);

  // 3. Counter counts up to real 17 (0.6..0.95)
  const countProg = mapProgress(effectProgress, 0.6, 0.95);
  const currentCount = Math.floor(countProg * fileCount);

  return (
    <div
      data-testid="visual-upload"
      data-progress={progress.toFixed(2)}
      className="w-full h-full flex flex-col justify-between p-2 sm:p-4 bg-transparent border-0 relative overflow-visible select-none pointer-events-none"
      style={{ minHeight: '380px' }}
    >
      {/* Top Header */}
      <div className="flex items-center justify-between pb-3 border-b border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] z-10">
        <div className="flex items-center gap-2">
          <Archive className="w-4 h-4 text-theme-primary" aria-hidden="true" />
          <span className="font-mono text-[13px] sm:text-[14px] font-semibold text-theme-text tracking-wide">
            Project ingestion
          </span>
        </div>
        <SampleDataTag size="sm" className="sm:text-[13px]" />
      </div>

      {/* Middle: Drop zone box + GitHub placeholder */}
      <div className="flex-1 my-3 min-h-0 flex flex-col justify-center gap-4 z-10">
        {/* Drop Zone Box */}
        <div className="vis-upload-dropzone border border-dashed border-theme-border rounded-2xl p-5 sm:p-6 bg-[color-mix(in_srgb,var(--theme-surface)_60%,transparent)] flex flex-col items-center justify-center gap-4 shadow-sm">
          {/* File Chip travelling in */}
          <div
            data-testid="upload-file-chip"
            className="vis-upload-chip flex items-center gap-3 px-4 py-2.5 rounded-xl bg-theme-surface border border-theme-primary shadow-[0_0_16px_var(--glow-primary)] transition-transform duration-200"
            style={{
              transform: `translate3d(${chipTranslateX.toFixed(1)}px, 0, 0)`,
              opacity: chipOpacity.toFixed(2),
            }}
          >
            <Archive className="w-4 h-4 text-theme-primary" aria-hidden="true" />
            <span className="font-mono text-[13px] sm:text-[14px] font-bold text-theme-text">
              demo-erp-sample.zip
            </span>
            <span className="text-[12px] sm:text-[13px] text-theme-text-muted font-medium">(4.7 kB)</span>
          </div>

          {/* Progress fill bar */}
          <div className="w-full max-w-[320px] sm:max-w-[400px] h-2.5 bg-[color-mix(in_srgb,var(--theme-border)_70%,transparent)] rounded-full overflow-hidden">
            <div
              className="vis-upload-bar h-full bg-theme-primary rounded-full transition-all duration-100"
              style={{ width: `${(barProg * 100).toFixed(1)}%` }}
            />
          </div>
        </div>

        {/* Read-only GitHub Input with Placeholder */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[color-mix(in_srgb,var(--theme-surface)_70%,transparent)] border border-theme-border shadow-sm">
          <div className="flex items-center gap-3 text-theme-text-muted min-w-0">
            <Github className="w-4 h-4 text-theme-text-muted flex-shrink-0" aria-hidden="true" />
            <span className="font-mono text-[13px] sm:text-[14px] text-theme-text-muted font-medium truncate">
              github.com/owner/repo
            </span>
          </div>
          <span className="text-[12px] sm:text-[13px] font-semibold text-theme-text flex-shrink-0 bg-theme-surface px-3 py-1.5 rounded-lg border border-theme-border shadow-xs">
            Public repos only
          </span>
        </div>
      </div>

      {/* Bottom Result Line */}
      <div className="flex items-center justify-between pt-3 border-t border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] z-10">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-theme-primary" aria-hidden="true" />
          <span
            data-testid="upload-result-line"
            className="font-mono text-[13px] sm:text-[14px] font-semibold text-theme-text"
          >
            {currentCount} files read · 0 executed
          </span>
        </div>
        <span className="text-[12px] sm:text-[13px] text-theme-text-muted font-medium">
          Static AST parsing
        </span>
      </div>
    </div>
  );
};
