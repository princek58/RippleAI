import React, { useState, useRef } from 'react';
import { History, ArrowUpRight, Sparkles, RotateCcw } from 'lucide-react';
import { FindingHistoryDialog } from './FindingHistoryDialog.js';
import type { FindingStatusInScan } from '../../../../shared/types.js';

export interface FindingHistoryBadgeProps {
  projectId: string;
  fingerprint?: string;
  historyStatus?: FindingStatusInScan | null;
  moved?: boolean;
  findingTitle?: string;
  showHistoryButton?: boolean;
}

export const FindingHistoryBadge: React.FC<FindingHistoryBadgeProps> = ({
  projectId,
  fingerprint,
  historyStatus,
  moved,
  findingTitle = 'Finding',
  showHistoryButton = false,
}) => {
  const [isDialogOpen, setIsDialogOpen] = useState<boolean>(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const isNew = historyStatus === 'new';
  const isRegressed = historyStatus === 'regressed';
  const hasStatusBadge = isNew || isRegressed;

  if (!hasStatusBadge && !moved && !showHistoryButton) {
    return null;
  }

  const handleOpenDialog = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (fingerprint) {
      setIsDialogOpen(true);
    }
  };

  return (
    <>
      <div className="inline-flex items-center gap-1.5 flex-wrap">
        {/* Status Badge: New */}
        {isNew && (
          <button
            ref={triggerRef}
            type="button"
            onClick={handleOpenDialog}
            data-testid="badge-history-new"
            aria-label="New finding. Click to view finding history"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-semibold uppercase tracking-wider transition-opacity hover:opacity-85 focus:outline-none focus-visible:ring-1 focus-visible:ring-forest dark:focus-visible:ring-lime cursor-pointer"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--history-new) 16%, transparent)',
              color: 'var(--history-new)',
              border: '1px solid color-mix(in srgb, var(--history-new) 30%, transparent)',
            }}
          >
            <Sparkles className="w-3 h-3" aria-hidden="true" />
            <span>New</span>
          </button>
        )}

        {/* Status Badge: Regressed */}
        {isRegressed && (
          <button
            ref={triggerRef}
            type="button"
            onClick={handleOpenDialog}
            data-testid="badge-history-regressed"
            aria-label="Regressed finding (previously fixed). Click to view finding history"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-semibold uppercase tracking-wider transition-opacity hover:opacity-85 focus:outline-none focus-visible:ring-1 focus-visible:ring-forest dark:focus-visible:ring-lime cursor-pointer"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--history-regressed) 16%, transparent)',
              color: 'var(--history-regressed)',
              border: '1px solid color-mix(in srgb, var(--history-regressed) 30%, transparent)',
            }}
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>Regressed</span>
          </button>
        )}

        {/* Line Moved Indicator */}
        {moved && (
          <span
            data-testid="badge-history-moved"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium text-theme-text-muted"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--theme-bg) 60%, transparent)',
              border: '1px solid color-mix(in srgb, var(--theme-border) 60%, transparent)',
            }}
            title="Line position shifted since previous scan"
          >
            <ArrowUpRight className="w-3 h-3 text-theme-text-muted" aria-hidden="true" />
            <span>line moved</span>
          </span>
        )}

        {/* Optional discrete History button if neither New nor Regressed */}
        {!hasStatusBadge && fingerprint && (
          <button
            ref={triggerRef}
            type="button"
            onClick={handleOpenDialog}
            data-testid="btn-finding-history"
            aria-label="View scan history for this finding"
            className="inline-flex items-center gap-1 text-xs text-theme-text-muted hover:text-theme-text hover:underline focus:outline-none focus-visible:ring-1 focus-visible:ring-forest dark:focus-visible:ring-lime cursor-pointer"
          >
            <History className="w-3 h-3" aria-hidden="true" />
            <span>History</span>
          </button>
        )}
      </div>

      {fingerprint && (
        <FindingHistoryDialog
          projectId={projectId}
          fingerprint={fingerprint}
          findingTitle={findingTitle}
          isOpen={isDialogOpen}
          onClose={() => setIsDialogOpen(false)}
          triggerRef={triggerRef}
        />
      )}
    </>
  );
};
