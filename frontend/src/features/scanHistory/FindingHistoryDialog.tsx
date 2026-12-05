import React, { useEffect, useState, useRef } from 'react';
import { X, Clock, AlertCircle } from 'lucide-react';
import { Button } from '../../components/ui/Button.js';
import { Skeleton } from '../../components/ui/Skeleton.js';
import { api, ApiClientError } from '../../lib/api.js';
import type { FindingHistoryEntry } from '../../../../shared/types.js';

export interface FindingHistoryDialogProps {
  projectId: string;
  fingerprint: string;
  findingTitle: string;
  isOpen: boolean;
  onClose: () => void;
  triggerRef?: React.RefObject<HTMLElement | null>;
}

export function formatHistoryDate(isoString: string): string {
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return isoString;
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return isoString;
  }
}

export const FindingHistoryDialog: React.FC<FindingHistoryDialogProps> = ({
  projectId,
  fingerprint,
  findingTitle,
  isOpen,
  onClose,
  triggerRef,
}) => {
  const [history, setHistory] = useState<FindingHistoryEntry[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isNotFound, setIsNotFound] = useState<boolean>(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen || !projectId || !fingerprint) {
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setError(null);
    setIsNotFound(false);

    api
      .getFindingHistory(projectId, fingerprint, controller.signal)
      .then((data) => {
        setHistory(data || []);
        setIsLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted || err.name === 'AbortError') return;
        setIsLoading(false);
        if (
          (err instanceof ApiClientError && err.status === 404) ||
          err.message?.includes('HISTORY_NOT_FOUND') ||
          err.message?.includes('not found')
        ) {
          setIsNotFound(true);
        } else {
          setError(err.message || 'Failed to load finding history');
        }
      });

    return () => {
      controller.abort();
    };
  }, [isOpen, projectId, fingerprint]);

  // Focus management and Escape key handling
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 50);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      triggerRef?.current?.focus();
    };
  }, [isOpen, onClose, triggerRef]);

  if (!isOpen) return null;

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="finding-history-title"
        data-testid="finding-history-dialog"
        className="w-full max-w-md bg-theme-surface border border-theme-border rounded-xl shadow-lg overflow-hidden flex flex-col max-h-[85vh] text-xs"
      >
        {/* Header */}
        <div className="p-3.5 border-b border-theme-border flex items-start justify-between gap-3 bg-theme-surface">
          <div className="min-w-0 flex-1">
            <h3 id="finding-history-title" className="font-semibold text-theme-text text-sm truncate">
              Finding History
            </h3>
            <p className="text-xs text-theme-text-muted truncate mt-0.5" title={findingTitle}>
              {findingTitle}
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            data-testid="finding-history-close"
            className="p-1 rounded-md text-theme-text-muted hover:text-theme-text hover:bg-theme-bg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 overflow-y-auto space-y-3 flex-1">
          {isLoading && (
            <div className="space-y-2.5" data-testid="finding-history-loading">
              <Skeleton className="h-6 w-full" />
              <Skeleton className="h-6 w-3/4" />
              <Skeleton className="h-6 w-5/6" />
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-severity-critical/10 border border-severity-critical/30 text-severity-critical flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="flex-1">{error}</span>
            </div>
          )}

          {isNotFound && (
            <div className="p-4 text-center text-theme-text-muted space-y-1" data-testid="finding-history-not-found">
              <Clock className="w-6 h-6 mx-auto opacity-40 mb-1" aria-hidden="true" />
              <p className="font-medium text-theme-text">No history recorded</p>
              <p className="text-xs">This finding has no recorded history entries.</p>
            </div>
          )}

          {!isLoading && !error && !isNotFound && history.length === 0 && (
            <p className="text-center text-theme-text-muted py-4">No scan entries available.</p>
          )}

          {!isLoading && !error && !isNotFound && history.length > 0 && (
            <ol
              className="relative border-l ml-2.5 space-y-3"
              style={{ borderColor: 'color-mix(in srgb, var(--theme-border) 80%, transparent)' }}
            >
              {history.map((entry, idx) => {
                const isNew = entry.status === 'new';
                const isFixed = entry.status === 'fixed';
                const isRegressed = entry.status === 'regressed';

                let dotColor = 'var(--history-open)';
                let badgeText = 'Still open';
                let badgeBg = 'color-mix(in srgb, var(--history-open) 15%, transparent)';
                let badgeFg = 'var(--history-open)';

                if (isNew) {
                  dotColor = 'var(--history-new)';
                  badgeText = 'New';
                  badgeBg = 'color-mix(in srgb, var(--history-new) 15%, transparent)';
                  badgeFg = 'var(--history-new)';
                } else if (isFixed) {
                  dotColor = 'var(--history-fixed)';
                  badgeText = 'Fixed';
                  badgeBg = 'color-mix(in srgb, var(--history-fixed) 15%, transparent)';
                  badgeFg = 'var(--history-fixed)';
                } else if (isRegressed) {
                  dotColor = 'var(--history-regressed)';
                  badgeText = 'Regressed';
                  badgeBg = 'color-mix(in srgb, var(--history-regressed) 15%, transparent)';
                  badgeFg = 'var(--history-regressed)';
                }

                let resolutionLabel: string | null = null;
                if (isFixed) {
                  if (entry.resolutionType === 'fixed_by_applied_fix') {
                    resolutionLabel = 'Fixed by an applied fix';
                  } else {
                    resolutionLabel = 'No longer detected';
                  }
                }

                return (
                  <li
                    key={entry.scanId || idx}
                    data-testid={`finding-history-item-${idx}`}
                    className="ml-4 space-y-1"
                  >
                    <span
                      className="absolute -left-1.5 mt-1.5 w-3 h-3 rounded-full border-2 border-theme-surface"
                      style={{ backgroundColor: dotColor }}
                      aria-hidden="true"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold uppercase tracking-wider"
                        style={{ backgroundColor: badgeBg, color: badgeFg }}
                      >
                        {badgeText}
                      </span>
                      <time
                        dateTime={entry.startedAt}
                        className="text-xs text-theme-text-muted font-mono"
                      >
                        {formatHistoryDate(entry.startedAt)}
                      </time>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-theme-text-muted">
                      {entry.line !== null && entry.line !== undefined && (
                        <span>Line {entry.line}</span>
                      )}
                      <span className="capitalize">{entry.severity} severity</span>
                    </div>

                    {resolutionLabel && (
                      <p className="text-xs text-theme-text-muted italic">
                        {resolutionLabel}
                      </p>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {/* Footer */}
        <div
          className="p-3 border-t border-theme-border flex justify-end"
          style={{ backgroundColor: 'color-mix(in srgb, var(--theme-bg) 30%, transparent)' }}
        >
          <Button size="sm" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
};
