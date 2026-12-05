import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Sparkles,
  Clock,
  CheckCircle2,
  RotateCcw,
  AlertCircle,
  RefreshCw,
  ArrowUpRight,
  ChevronDown,
} from 'lucide-react';
import { Button } from '../../components/ui/Button.js';
import { Skeleton } from '../../components/ui/Skeleton.js';
import { SeverityBadge } from '../../components/ui/SeverityBadge.js';
import { api, getFriendlyErrorMessage } from '../../lib/api.js';
import { ruleLabel } from '../investigations/investigationsUrl.js';
import type {
  Scan,
  ScanDiffResponse,
  DiffItem,
  FindingSeverity,
} from '../../../../shared/types.js';

export interface ScanDiffPanelProps {
  projectId: string;
  scans: Scan[];
  onSelectFinding?: (id: string) => void;
  className?: string;
}

import type { DiffTab } from './types.js';
export type { DiffTab };

export function formatScanOptionLabel(scan: Scan, index: number, isLatest: boolean): string {
  const dateStr = new Date(scan.started_at).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const totalFindings = scan.counts?.total ?? scan.files_total ?? 0;
  return `${isLatest ? 'Latest scan' : `Scan ${index + 1}`} (${dateStr}) — ${totalFindings} findings`;
}

export const ScanDiffPanel: React.FC<ScanDiffPanelProps> = ({
  projectId,
  scans,
  onSelectFinding,
  className = '',
}) => {
  // Retained completed scans newest first
  const completedScans = useMemo(() => {
    return (scans || [])
      .filter((s) => s.status === 'completed')
      .slice()
      .sort((a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime())
      .slice(0, 10);
  }, [scans]);

  const latestScanId = completedScans[0]?.id ?? null;
  const previousScanId = completedScans[1]?.id ?? (completedScans.length === 1 ? null : completedScans[0]?.id ?? null);

  const [fromScanId, setFromScanId] = useState<string | null>(previousScanId);
  const [toScanId, setToScanId] = useState<string | null>(latestScanId);
  const [activeTab, setActiveTab] = useState<DiffTab>('new');
  const [diff, setDiff] = useState<ScanDiffResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState<number>(0);

  // Sync default from/to when scans prop updates (e.g. after a rescan)
  useEffect(() => {
    if (completedScans.length >= 2) {
      setFromScanId(completedScans[1].id);
      setToScanId(completedScans[0].id);
    } else if (completedScans.length === 1) {
      setFromScanId(null);
      setToScanId(completedScans[0].id);
    } else {
      setFromScanId(null);
      setToScanId(null);
    }
  }, [completedScans.length, completedScans[0]?.id]);

  const loadDiff = useCallback(() => {
    if (!projectId || !toScanId) {
      setIsLoading(false);
      return () => {};
    }

    const controller = new AbortController();
    setIsLoading(true);
    setError(null);

    api
      .getScanDiff(projectId, fromScanId, toScanId, controller.signal)
      .then((res) => {
        setDiff(res);
        setIsLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted || err.name === 'AbortError') return;
        setIsLoading(false);
        if (err?.code === 'SCAN_REQUIRED' || err?.message?.includes('SCAN_REQUIRED')) {
          setError('Scan this project first');
        } else if (err?.code === 'SCAN_NOT_FOUND' || err?.message?.includes('SCAN_NOT_FOUND')) {
          setError('Scan not found');
        } else {
          setError(err?.message || getFriendlyErrorMessage(err) || 'Failed to load changes between scans');
        }
      });

    return () => {
      controller.abort();
    };
  }, [projectId, fromScanId, toScanId, retryKey]);

  useEffect(() => {
    const cancel = loadDiff();
    return () => cancel();
  }, [loadDiff]);

  if (completedScans.length === 0) {
    return null;
  }

  const counts = diff?.counts ?? {
    total: 0,
    new: 0,
    stillOpen: 0,
    fixed: 0,
    regressed: 0,
    moved: 0,
    fixedByAppliedFix: 0,
    noLongerDetected: 0,
  };

  const handleTabKeyDown = (e: React.KeyboardEvent, currentTab: DiffTab) => {
    const tabs: DiffTab[] = ['new', 'still_open', 'fixed', 'regressed'];
    const idx = tabs.indexOf(currentTab);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const nextTab = tabs[(idx + 1) % tabs.length];
      setActiveTab(nextTab);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prevTab = tabs[(idx - 1 + tabs.length) % tabs.length];
      setActiveTab(prevTab);
    }
  };

  const renderItemRow = (item: DiffItem, idx: number) => {
    const movedLabel = item.moved
      ? item.previousLineStart && item.lineStart
        ? `line moved from ${item.previousLineStart} to ${item.lineStart}`
        : 'line moved'
      : null;

    return (
      <div
        key={item.fingerprint || idx}
        data-testid={`diff-item-${item.fingerprint}`}
        className="p-3 bg-theme-surface border border-theme-border rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-theme-bg transition-colors"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-theme-text">{item.title}</span>
            <span className="text-xs text-theme-text-muted px-1.5 py-0.5 rounded bg-theme-bg border border-theme-border">
              {ruleLabel(item.ruleId)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-theme-text-muted">
            {item.filePath && <span className="font-mono truncate max-w-xs">{item.filePath}</span>}
            {item.lineStart !== null && item.lineStart !== undefined && (
              <span>Line {item.lineStart}</span>
            )}
            {movedLabel && (
              <span className="inline-flex items-center gap-0.5 text-forest dark:text-lime font-medium">
                <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                {movedLabel}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <SeverityBadge severity={item.severity as FindingSeverity} size="sm" />
          {(item as any).findingId && onSelectFinding && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onSelectFinding((item as any).findingId)}
              className="text-xs h-7 px-2"
            >
              View
            </Button>
          )}
        </div>
      </div>
    );
  };

  return (
    <section
      aria-label="Changes since last scan"
      data-testid="scan-diff-panel"
      className={`w-full bg-theme-surface border border-theme-border rounded-xl shadow-xs overflow-hidden ${className}`}
    >
      {/* Header and Selectors */}
      <div className="p-3.5 sm:p-4 border-b border-theme-border bg-theme-surface space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-heading font-bold text-base text-theme-text">
              Changes since last scan
            </h3>
            <p className="text-xs text-theme-text-muted mt-0.5">
              Review new, persistent, fixed, or regressed findings between completed scans.
            </p>
          </div>

          {/* From / To Selectors */}
          {completedScans.length >= 2 && (
            <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="scan-diff-selectors">
              <div className="flex items-center gap-1.5">
                <label htmlFor="diff-from-scan" className="text-theme-text-muted font-medium">
                  From:
                </label>
                <div className="relative">
                  <select
                    id="diff-from-scan"
                    data-testid="diff-from-select"
                    value={fromScanId || ''}
                    onChange={(e) => setFromScanId(e.target.value)}
                    className="h-8 pl-2 pr-7 text-xs rounded-md border border-theme-border bg-theme-surface text-theme-text focus:outline-none focus:ring-1 focus:ring-forest dark:focus:ring-lime"
                  >
                    {completedScans.map((s, idx) => (
                      <option key={s.id} value={s.id}>
                        {formatScanOptionLabel(s, idx, idx === 0)}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-theme-text-muted" aria-hidden="true" />
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <label htmlFor="diff-to-scan" className="text-theme-text-muted font-medium">
                  To:
                </label>
                <div className="relative">
                  <select
                    id="diff-to-scan"
                    data-testid="diff-to-select"
                    value={toScanId || ''}
                    onChange={(e) => setToScanId(e.target.value)}
                    className="h-8 pl-2 pr-7 text-xs rounded-md border border-theme-border bg-theme-surface text-theme-text focus:outline-none focus:ring-1 focus:ring-forest dark:focus:ring-lime"
                  >
                    {completedScans.map((s, idx) => (
                      <option key={s.id} value={s.id}>
                        {formatScanOptionLabel(s, idx, idx === 0)}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-theme-text-muted" aria-hidden="true" />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 4 Category Tabs */}
        <div
          role="tablist"
          aria-label="Scan changes categories"
          className="flex items-center gap-1 overflow-x-auto border-b border-theme-border pb-px text-xs"
        >
          {/* Tab 1: New */}
          <button
            id="tab-diff-new"
            role="tab"
            type="button"
            data-testid="tab-diff-new"
            aria-selected={activeTab === 'new'}
            aria-controls="panel-diff-new"
            tabIndex={activeTab === 'new' ? 0 : -1}
            onClick={() => setActiveTab('new')}
            onKeyDown={(e) => handleTabKeyDown(e, 'new')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 font-medium border-b-2 transition-colors cursor-pointer select-none ${
              activeTab === 'new'
                ? 'border-forest dark:border-lime text-theme-text'
                : 'border-transparent text-theme-text-muted hover:text-theme-text'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--history-new)' }} aria-hidden="true" />
            <span>New</span>
            <span
              className="ml-1 px-1.5 py-0.2 rounded-full text-xs font-semibold"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--history-new) 16%, transparent)',
                color: 'var(--history-new)',
              }}
            >
              +{counts.new}
            </span>
          </button>

          {/* Tab 2: Still open */}
          <button
            id="tab-diff-still_open"
            role="tab"
            type="button"
            data-testid="tab-diff-still_open"
            aria-selected={activeTab === 'still_open'}
            aria-controls="panel-diff-still_open"
            tabIndex={activeTab === 'still_open' ? 0 : -1}
            onClick={() => setActiveTab('still_open')}
            onKeyDown={(e) => handleTabKeyDown(e, 'still_open')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 font-medium border-b-2 transition-colors cursor-pointer select-none ${
              activeTab === 'still_open'
                ? 'border-forest dark:border-lime text-theme-text'
                : 'border-transparent text-theme-text-muted hover:text-theme-text'
            }`}
          >
            <Clock className="w-3.5 h-3.5" style={{ color: 'var(--history-open)' }} aria-hidden="true" />
            <span>Still open</span>
            <span
              className="ml-1 px-1.5 py-0.2 rounded-full text-xs font-semibold"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--history-open) 16%, transparent)',
                color: 'var(--history-open)',
              }}
            >
              {counts.stillOpen}
            </span>
          </button>

          {/* Tab 3: Fixed */}
          <button
            id="tab-diff-fixed"
            role="tab"
            type="button"
            data-testid="tab-diff-fixed"
            aria-selected={activeTab === 'fixed'}
            aria-controls="panel-diff-fixed"
            tabIndex={activeTab === 'fixed' ? 0 : -1}
            onClick={() => setActiveTab('fixed')}
            onKeyDown={(e) => handleTabKeyDown(e, 'fixed')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 font-medium border-b-2 transition-colors cursor-pointer select-none ${
              activeTab === 'fixed'
                ? 'border-forest dark:border-lime text-theme-text'
                : 'border-transparent text-theme-text-muted hover:text-theme-text'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" style={{ color: 'var(--history-fixed)' }} aria-hidden="true" />
            <span>Fixed</span>
            <span
              className="ml-1 px-1.5 py-0.2 rounded-full text-xs font-semibold"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--history-fixed) 16%, transparent)',
                color: 'var(--history-fixed)',
              }}
            >
              −{counts.fixed}
            </span>
          </button>

          {/* Tab 4: Regressed */}
          <button
            id="tab-diff-regressed"
            role="tab"
            type="button"
            data-testid="tab-diff-regressed"
            aria-selected={activeTab === 'regressed'}
            aria-controls="panel-diff-regressed"
            tabIndex={activeTab === 'regressed' ? 0 : -1}
            onClick={() => setActiveTab('regressed')}
            onKeyDown={(e) => handleTabKeyDown(e, 'regressed')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 font-medium border-b-2 transition-colors cursor-pointer select-none ${
              activeTab === 'regressed'
                ? 'border-forest dark:border-lime text-theme-text'
                : 'border-transparent text-theme-text-muted hover:text-theme-text'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" style={{ color: 'var(--history-regressed)' }} aria-hidden="true" />
            <span>Regressed</span>
            <span
              className="ml-1 px-1.5 py-0.2 rounded-full text-xs font-semibold"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--history-regressed) 16%, transparent)',
                color: 'var(--history-regressed)',
              }}
            >
              ↺{counts.regressed}
            </span>
          </button>
        </div>
      </div>

      {/* Tab Panels */}
      <div className="p-3.5 sm:p-4">
        {isLoading && (
          <div className="space-y-3" data-testid="scan-diff-loading">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        )}

        {error && (
          <div
            data-testid="scan-diff-error"
            className="p-3 rounded-lg bg-severity-critical/10 border border-severity-critical/30 text-severity-critical flex items-center justify-between gap-3 text-xs"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setRetryKey((k) => k + 1)}
              data-testid="scan-diff-retry"
              className="gap-1 h-7 text-xs"
            >
              <RefreshCw className="w-3 h-3" aria-hidden="true" />
              <span>Retry</span>
            </Button>
          </div>
        )}

        {/* Baseline State: Single scan */}
        {!isLoading && !error && diff?.baseline && (
          <div
            data-testid="scan-diff-baseline"
            className="p-4 rounded-lg bg-theme-bg border border-theme-border text-center space-y-1.5 text-xs"
          >
            <p className="font-semibold text-theme-text">First scan - nothing to compare yet</p>
            <p className="text-theme-text-muted leading-relaxed max-w-md mx-auto">
              All {counts.total} findings are initial detections. Run a re-scan after modifying files to see new, fixed, or regressed issues.
            </p>
          </div>
        )}

        {/* Tab Content */}
        {!isLoading && !error && !diff?.baseline && diff && (
          <div
            id={`panel-diff-${activeTab}`}
            role="tabpanel"
            aria-labelledby={`tab-diff-${activeTab}`}
            data-testid={`panel-diff-${activeTab}`}
            className="space-y-3"
          >
            {/* New Tab */}
            {activeTab === 'new' && (
              <>
                {diff.new.length === 0 ? (
                  <p className="text-xs text-theme-text-muted text-center py-4">
                    No new findings detected in this comparison.
                  </p>
                ) : (
                  <div className="space-y-2">{diff.new.map(renderItemRow)}</div>
                )}
              </>
            )}

            {/* Still Open Tab */}
            {activeTab === 'still_open' && (
              <>
                {diff.stillOpen.length === 0 ? (
                  <p className="text-xs text-theme-text-muted text-center py-4">
                    No still open findings.
                  </p>
                ) : (
                  <div className="space-y-2">{diff.stillOpen.map(renderItemRow)}</div>
                )}
              </>
            )}

            {/* Fixed Tab with Split */}
            {activeTab === 'fixed' && (
              <>
                {diff.fixed.length === 0 ? (
                  <p className="text-xs text-theme-text-muted text-center py-4">
                    No fixed findings in this comparison.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {/* Sub-bucket A: Fixed by an applied fix */}
                    {diff.fixed.filter((i) => i.resolutionType === 'fixed_by_applied_fix').length > 0 && (
                      <div className="space-y-2" data-testid="fixed-by-applied-fix-section">
                        <div className="flex items-center gap-2">
                          <h4 className="font-semibold text-xs text-theme-text">
                            Fixed by an applied fix
                          </h4>
                          <span className="text-xs text-theme-text-muted">
                            ({diff.fixed.filter((i) => i.resolutionType === 'fixed_by_applied_fix').length})
                          </span>
                        </div>
                        <div className="space-y-2">
                          {diff.fixed
                            .filter((i) => i.resolutionType === 'fixed_by_applied_fix')
                            .map(renderItemRow)}
                        </div>
                      </div>
                    )}

                    {/* Sub-bucket B: No longer detected */}
                    {diff.fixed.filter((i) => i.resolutionType !== 'fixed_by_applied_fix').length > 0 && (
                      <div className="space-y-2" data-testid="no-longer-detected-section">
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-semibold text-xs text-theme-text">
                              No longer detected
                            </h4>
                            <span className="text-xs text-theme-text-muted">
                              ({diff.fixed.filter((i) => i.resolutionType !== 'fixed_by_applied_fix').length})
                            </span>
                          </div>
                          <p className="text-xs text-theme-text-muted leading-relaxed mt-0.5">
                            The finding is absent from the latest scan; the app does not run code.
                          </p>
                        </div>
                        <div className="space-y-2">
                          {diff.fixed
                            .filter((i) => i.resolutionType !== 'fixed_by_applied_fix')
                            .map(renderItemRow)}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {/* Regressed Tab */}
            {activeTab === 'regressed' && (
              <>
                {diff.regressed.length === 0 ? (
                  <p className="text-xs text-theme-text-muted text-center py-4">
                    No regressed findings in this comparison.
                  </p>
                ) : (
                  <div className="space-y-2">{diff.regressed.map(renderItemRow)}</div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
