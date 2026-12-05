import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  AlertCircle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { Button } from '../../components/ui/Button.js';
import { Skeleton } from '../../components/ui/Skeleton.js';
import { api } from '../../lib/api.js';
import type { Scan } from '../../../../shared/types.js';

export interface ScanHistoryStripProps {
  projectId: string;
  initialScans?: Scan[];
  selectedScanId?: string | null;
  onSelectScan?: (scan: Scan) => void;
}

export function formatScanDateTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return isoString;
    return d.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return isoString;
  }
}

export function formatStatus(status: string): string {
  if (!status) return '';
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function getScanStatusIcon(status: string) {
  switch (status.toLowerCase()) {
    case 'completed':
      return (
        <CheckCircle2
          className="w-3.5 h-3.5 shrink-0"
          style={{ color: 'var(--history-fixed)' }}
          aria-hidden="true"
        />
      );
    case 'failed':
      return (
        <XCircle
          className="w-3.5 h-3.5 text-severity-critical shrink-0"
          aria-hidden="true"
        />
      );
    case 'running':
      return (
        <RefreshCw
          className="w-3.5 h-3.5 animate-spin shrink-0 text-forest dark:text-lime"
          aria-hidden="true"
        />
      );
    default:
      return (
        <Clock
          className="w-3.5 h-3.5 text-theme-text-muted shrink-0"
          aria-hidden="true"
        />
      );
  }
}

export const ScanHistoryStrip: React.FC<ScanHistoryStripProps> = ({
  projectId,
  initialScans,
  selectedScanId,
  onSelectScan,
}) => {
  const [scans, setScans] = useState<Scan[]>(initialScans || []);
  const [isLoading, setIsLoading] = useState<boolean>(!initialScans);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState<number>(0);
  const [isExpandedMobile, setIsExpandedMobile] = useState<boolean>(false);

  const fetchScans = useCallback(() => {
    if (!projectId) return () => {};

    const controller = new AbortController();
    setIsLoading(true);
    setError(null);

    api
      .getScans(projectId, controller.signal)
      .then((data) => {
        // Sort newest first by started_at and take up to 10
        const sorted = (data || [])
          .slice()
          .sort(
            (a, b) =>
              new Date(b.started_at).getTime() - new Date(a.started_at).getTime()
          )
          .slice(0, 10);
        setScans(sorted);
        setIsLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted || err.name === 'AbortError') {
          return;
        }
        setIsLoading(false);
        setError(err.message || 'Failed to load scan history');
      });

    return () => {
      controller.abort();
    };
  }, [projectId, retryKey]);

  useEffect(() => {
    if (initialScans) {
      const sorted = initialScans
        .slice()
        .sort((a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime())
        .slice(0, 10);
      setScans(sorted);
      setIsLoading(false);
      return;
    }
    const cancel = fetchScans();
    return () => {
      cancel();
    };
  }, [fetchScans, initialScans]);

  // Loading skeleton state
  if (isLoading) {
    return (
      <div
        data-testid="scan-history-loading"
        className="w-full bg-theme-surface border border-theme-border rounded-lg p-2.5 sm:p-3"
      >
        <div className="flex items-center justify-between gap-4">
          <Skeleton className="h-4 w-64" />
          <Skeleton className="h-4 w-40 hidden sm:block" />
        </div>
      </div>
    );
  }

  // Error state with retry
  if (error) {
    return (
      <div
        data-testid="scan-history-error"
        className="w-full bg-theme-surface border border-theme-border rounded-lg p-2.5 sm:p-3 flex items-center justify-between gap-3 text-xs"
      >
        <div className="flex items-center gap-2 text-severity-critical">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setRetryKey((k) => k + 1)}
          data-testid="scan-history-retry"
          className="gap-1 h-7 text-xs"
          aria-label="Retry loading scan history"
        >
          <RefreshCw className="w-3 h-3" aria-hidden="true" />
          <span>Retry</span>
        </Button>
      </div>
    );
  }

  if (scans.length === 0) {
    return null;
  }

  const latestScan = scans[0];
  const completedWithCounts = scans.filter((s) => s.status === 'completed' && s.counts);
  const isFirstScanOnly = completedWithCounts.length <= 1;

  const renderDeltaChips = (scan: Scan) => {
    if (scan.status !== 'completed') {
      return null;
    }

    if (scan.counts === null || scan.counts === undefined) {
      return (
        <span className="text-xs text-theme-text-muted italic">
          No history data (scanned before history was recorded)
        </span>
      );
    }

    if (isFirstScanOnly) {
      return (
        <span
          data-testid="scan-history-first-scan"
          className="text-xs text-theme-text-muted italic"
        >
          First scan - nothing to compare yet
        </span>
      );
    }

    const { new: newCount, fixed: fixedCount, regressed: regressedCount, total } = scan.counts;

    return (
      <div className="flex items-center gap-1.5 flex-wrap text-xs">
        <span className="font-semibold text-theme-text">
          {total} findings
        </span>
        <span
          data-testid={`delta-new-${scan.id}`}
          className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded font-medium"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--history-new) 14%, transparent)',
            color: 'var(--history-new)',
          }}
          title={`${newCount} new findings`}
        >
          +{newCount} new
        </span>
        <span
          data-testid={`delta-fixed-${scan.id}`}
          className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded font-medium"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--history-fixed) 14%, transparent)',
            color: 'var(--history-fixed)',
          }}
          title={`${fixedCount} fixed findings`}
        >
          −{fixedCount} fixed
        </span>
        <span
          data-testid={`delta-regressed-${scan.id}`}
          className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded font-medium"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--history-regressed) 14%, transparent)',
            color: 'var(--history-regressed)',
          }}
          title={`${regressedCount} regressed findings`}
        >
          ↺{regressedCount} regressed
        </span>
      </div>
    );
  };

  return (
    <section
      aria-label="Scan history"
      data-testid="scan-history-strip"
      className="w-full bg-theme-surface border border-theme-border rounded-lg shadow-2xs overflow-hidden text-xs"
    >
      {/* Mobile Collapsed View */}
      <div className="sm:hidden">
        <div className="p-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0 flex-1">
            <span className="font-semibold text-theme-text text-xs">
              Scan history. Timing is a hint, not proof.
            </span>
            <div className="flex items-center gap-1.5 text-theme-text-muted min-w-0 text-xs">
              {getScanStatusIcon(latestScan.status)}
              <span className="truncate" title={formatScanDateTime(latestScan.started_at)}>
                {formatScanDateTime(latestScan.started_at)}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsExpandedMobile(!isExpandedMobile)}
            data-testid="scan-history-mobile-toggle"
            aria-expanded={isExpandedMobile}
            className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium text-forest dark:text-lime hover:bg-theme-bg border border-theme-border focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime"
          >
            <span>{isExpandedMobile ? 'Collapse' : 'Expand'}</span>
            {isExpandedMobile ? (
              <ChevronUp className="w-3 h-3" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3 h-3" aria-hidden="true" />
            )}
          </button>
        </div>

        {isExpandedMobile && (
          <div
            data-testid="scan-history-mobile-expanded"
            className="border-t border-theme-border p-2.5 space-y-2 bg-theme-bg"
          >
            {scans.map((scan, idx) => (
              <div
                key={scan.id || idx}
                data-testid={`scan-history-item-${scan.id}`}
                onClick={() => onSelectScan?.(scan)}
                className={`p-2 rounded bg-theme-surface border border-theme-border space-y-1.5 ${
                  selectedScanId === scan.id ? 'ring-2 ring-forest dark:ring-lime' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-medium text-theme-text">
                    {getScanStatusIcon(scan.status)}
                    <span className="capitalize">{formatStatus(scan.status)}</span>
                  </div>
                  <time
                    dateTime={scan.started_at}
                    className="text-xs text-theme-text-muted font-mono"
                  >
                    {formatScanDateTime(scan.started_at)}
                  </time>
                </div>
                {renderDeltaChips(scan)}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Desktop / Tablet View */}
      <div className="hidden sm:block p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-theme-text">
              Scan history. Timing is a hint, not proof.
            </span>
          </div>
          <span className="text-xs text-theme-text-muted">
            Latest {scans.length} {scans.length === 1 ? 'scan' : 'scans'}
          </span>
        </div>

        <div className="divide-y divide-theme-border border border-theme-border rounded-md bg-theme-bg overflow-hidden">
          {scans.map((scan, idx) => {
            const isSelected = selectedScanId === scan.id;

            return (
              <div
                key={scan.id || idx}
                data-testid={`scan-history-item-${scan.id}`}
                role={onSelectScan ? 'button' : undefined}
                tabIndex={onSelectScan ? 0 : undefined}
                onClick={() => onSelectScan?.(scan)}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && onSelectScan) {
                    e.preventDefault();
                    onSelectScan(scan);
                  }
                }}
                className={`p-2.5 flex flex-wrap items-center justify-between gap-2 transition-colors ${
                  onSelectScan ? 'cursor-pointer hover:bg-theme-surface focus:outline-none focus-visible:bg-theme-surface' : ''
                } ${isSelected ? 'bg-theme-surface-active font-medium' : ''}`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex items-center gap-1.5 shrink-0 font-medium text-theme-text">
                    {getScanStatusIcon(scan.status)}
                    <span className="capitalize">{formatStatus(scan.status)}</span>
                  </div>
                  <time
                    dateTime={scan.started_at}
                    className="text-xs text-theme-text-muted font-mono shrink-0"
                  >
                    {formatScanDateTime(scan.started_at)}
                  </time>
                  {scan.notes && (
                    <span className="text-xs text-theme-text-muted truncate max-w-xs" title={scan.notes}>
                      {scan.notes}
                    </span>
                  )}
                </div>

                <div className="shrink-0">
                  {renderDeltaChips(scan)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
