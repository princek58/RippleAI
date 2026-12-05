import React from 'react';
import { SAMPLE_SCAN } from '../sampleScan.js';
import { SampleDataTag } from '../../../../components/ui/SampleDataTag.js';
import { mapProgress } from '../storyMath.js';

export interface VisualProps {
  progress?: number;
  isReducedMotion?: boolean;
}

/**
 * Pure helper to derive truthful singular/plural noun for impacted items.
 * If all impacted items are files, returns 'file' / 'files'.
 * If some impacted items are non-files (e.g. API endpoints), returns 'item' / 'items'.
 */
export function formatImpactNoun(count: number, allFiles: boolean): string {
  if (count === 1) return allFiles ? 'file' : 'item';
  return allFiles ? 'files' : 'items';
}

export const ProblemVisual: React.FC<VisualProps> = ({
  progress = 1,
  isReducedMotion = false,
}) => {
  const { impactNoticeService } = SAMPLE_SCAN;
  const files = SAMPLE_SCAN.files; // 17 real files

  // Truthfully derive impacted items and count from real scan rounds
  const allImpacted = impactNoticeService.rounds.flatMap((r) => r.items);
  const totalAffected = allImpacted.length; // 6 real items across 3 rounds
  const allFiles = allImpacted.every((i) => i.type !== 'api');
  const nonFileEndpoints = allImpacted.filter((i) => !files.some((f) => f.name === i.name));

  // Scrubbed effect progress mapped from q in [0.2, 0.9]
  const q = isReducedMotion ? 1 : progress;
  const effectProgress = mapProgress(q, 0.2, 0.9);

  // Blast effect calculations (3 expanding rings from noticeService.js)
  const r1Prog = mapProgress(effectProgress, 0.1, 0.65);
  const r1Scale = 1 + r1Prog * 2.8;
  const r1Opacity = r1Prog > 0 && r1Prog < 1 ? Math.sin(r1Prog * Math.PI) * 0.75 : 0;

  const r2Prog = mapProgress(effectProgress, 0.25, 0.8);
  const r2Scale = 1 + r2Prog * 3.0;
  const r2Opacity = r2Prog > 0 && r2Prog < 1 ? Math.sin(r2Prog * Math.PI) * 0.7 : 0;

  const r3Prog = mapProgress(effectProgress, 0.4, 0.95);
  const r3Scale = 1 + r3Prog * 3.2;
  const r3Opacity = r3Prog > 0 && r3Prog < 1 ? Math.sin(r3Prog * Math.PI) * 0.65 : 0;

  // Counter counts up from 0 to totalAffected (6)
  const currentLitCount = isReducedMotion
    ? totalAffected
    : Math.min(totalAffected, Math.floor(effectProgress * (totalAffected + 0.99)));

  return (
    <div
      data-testid="visual-problem"
      data-progress={progress.toFixed(2)}
      className="w-full h-full flex flex-col justify-between p-2 sm:p-4 bg-transparent border-0 relative overflow-visible select-none pointer-events-none"
      style={{ minHeight: '380px' }}
    >
      {/* Top Header */}
      <div className="flex items-center justify-between pb-3 border-b border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] z-10">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-[var(--severity-high)]" aria-hidden="true" />
          <span className="font-mono text-[13px] sm:text-[14px] font-semibold text-theme-text tracking-wide">
            demo-erp-sample / files
          </span>
        </div>
        <SampleDataTag size="sm" className="sm:text-[13px]" />
      </div>

      {/* Middle Grid with Tangle Lines & BLAST */}
      <div className="relative flex-1 my-3 min-h-0 flex flex-col items-center justify-center gap-3">
        {/* Faint SVG Tangle Lines */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none opacity-40"
          aria-hidden="true"
        >
          <line x1="20%" y1="25%" x2="50%" y2="50%" stroke="var(--theme-border)" strokeWidth="1.5" />
          <line x1="50%" y1="50%" x2="80%" y2="25%" stroke="var(--theme-border)" strokeWidth="1.5" />
          <line x1="50%" y1="50%" x2="35%" y2="75%" stroke="var(--theme-border)" strokeWidth="1.5" />
          <line x1="50%" y1="50%" x2="65%" y2="75%" stroke="var(--theme-border)" strokeWidth="1.5" />
          <line x1="20%" y1="25%" x2="35%" y2="75%" stroke="var(--theme-border)" strokeWidth="1.2" strokeDasharray="3 3" />
          <line x1="80%" y1="25%" x2="65%" y2="75%" stroke="var(--theme-border)" strokeWidth="1.2" />
          <line x1="35%" y1="75%" x2="65%" y2="75%" stroke="var(--theme-border)" strokeWidth="1.2" />
        </svg>

        {/* 17 File Tiles in responsive grid */}
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 w-full z-10">
          {files.map((file) => {
            const isEdited = file.name === 'noticeService.js';
            const impactIndex = allImpacted.findIndex((i) => i.name === file.name);
            const isLit = isEdited
              ? effectProgress >= 0.1
              : impactIndex >= 0 && currentLitCount >= impactIndex + 1;

            return (
              <div
                key={file.name}
                data-testid={isEdited ? 'problem-edited-tile' : `problem-tile-${file.name}`}
                className={`vis-problem-tile relative flex items-center justify-between px-3 py-2 rounded-xl text-[13px] sm:text-[14px] font-mono transition-all duration-300 ${
                  isEdited
                    ? 'vis-problem-edited bg-theme-surface border-2 border-[var(--severity-high)] shadow-[0_0_20px_var(--glow-impact)] ring-1 ring-[color-mix(in_srgb,var(--severity-high)_40%,transparent)]'
                    : isLit
                    ? 'bg-theme-surface border border-[var(--severity-high)] text-[var(--severity-high)] shadow-[0_0_12px_var(--glow-impact)]'
                    : 'bg-[color-mix(in_srgb,var(--theme-surface)_90%,transparent)] border border-theme-border text-theme-text-muted hover:text-theme-text'
                }`}
              >
                {/* Blast rings expanding from noticeService.js tile */}
                {isEdited && !isReducedMotion && (
                  <>
                    <span
                      data-testid="problem-blast-ring"
                      className="absolute inset-0 rounded-xl border-2 border-[var(--severity-high)] pointer-events-none"
                      style={{
                        transform: `scale(${r1Scale.toFixed(2)})`,
                        opacity: r1Opacity.toFixed(3),
                      }}
                    />
                    <span
                      data-testid="problem-blast-ring"
                      className="absolute inset-0 rounded-xl border border-[var(--severity-high)] pointer-events-none"
                      style={{
                        transform: `scale(${r2Scale.toFixed(2)})`,
                        opacity: r2Opacity.toFixed(3),
                      }}
                    />
                    <span
                      data-testid="problem-blast-ring"
                      className="absolute inset-0 rounded-xl border border-[var(--severity-high)] pointer-events-none"
                      style={{
                        transform: `scale(${r3Scale.toFixed(2)})`,
                        opacity: r3Opacity.toFixed(3),
                      }}
                    />
                  </>
                )}

                <span
                  className={`truncate max-w-[95px] sm:max-w-[125px] ${
                    isEdited || isLit ? 'text-theme-text font-bold' : 'font-medium'
                  }`}
                >
                  {file.name}
                </span>

                {isEdited && (
                  <span className="ml-1 text-[12px] sm:text-[13px] font-bold px-1.5 py-0.5 rounded bg-[var(--severity-high)] text-theme-surface flex-shrink-0">
                    edit
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Small chips below grid for impacted API endpoints that have no tile */}
        {nonFileEndpoints.length > 0 && (
          <div
            data-testid="problem-api-chips"
            className="w-full flex flex-wrap items-center gap-2 pt-1 z-10"
          >
            <span className="text-[12px] sm:text-[13px] font-mono text-theme-text-muted">
              Impacted endpoints:
            </span>
            {nonFileEndpoints.map((item) => {
              const impactIndex = allImpacted.findIndex((i) => i.name === item.name);
              const isLit = impactIndex >= 0 && currentLitCount >= impactIndex + 1;
              return (
                <span
                  key={item.name}
                  data-testid={`problem-api-chip-${item.name}`}
                  data-lit={isLit ? 'true' : 'false'}
                  className={`px-2.5 py-1 rounded-md font-mono text-[12px] sm:text-[13px] border transition-colors duration-200 ${
                    isLit
                      ? 'bg-theme-surface border-[var(--severity-high)] text-[var(--severity-high)] shadow-[0_0_12px_var(--glow-impact)] font-semibold'
                      : 'bg-[color-mix(in_srgb,var(--theme-surface)_90%,transparent)] border-theme-border text-theme-text-muted font-medium'
                  }`}
                >
                  {item.name}
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Counter Bar */}
      <div className="flex items-center justify-between pt-3 border-t border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] z-10">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[var(--severity-high)] animate-pulse" aria-hidden="true" />
          <span
            data-testid="problem-counter"
            className="font-mono text-[13px] sm:text-[14px] font-semibold text-theme-text"
          >
            1 edit · {currentLitCount} {formatImpactNoun(currentLitCount, allFiles)} affected
          </span>
        </div>
        <span className="font-mono text-[12px] sm:text-[13px] text-theme-text-muted">
          17 files in project
        </span>
      </div>
    </div>
  );
};
