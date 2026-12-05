import type {
  ScanFindingLedgerItem,
  DiffOptions,
  DiffHistory,
  DiffItem,
  ScanDiffResult,
  FindingStatusInScan,
  FindingResolutionType,
  SeverityDelta,
  SeverityCountWithDelta,
} from './types.js';

const SEVERITY_ORDER: Record<string, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  unknown: 4,
};

function normalizeSeverity(sev?: string): 'critical' | 'high' | 'medium' | 'low' | 'unknown' {
  const s = (sev || '').toLowerCase().trim();
  if (s in SEVERITY_ORDER) {
    return s as any;
  }
  return 'unknown';
}

function sortDiffItems(items: DiffItem[]): DiffItem[] {
  return items.slice().sort((a, b) => {
    const sevA = SEVERITY_ORDER[a.severity] ?? 99;
    const sevB = SEVERITY_ORDER[b.severity] ?? 99;
    if (sevA !== sevB) return sevA - sevB;

    const pathA = a.filePath || '';
    const pathB = b.filePath || '';
    if (pathA !== pathB) return pathA.localeCompare(pathB);

    const lineA = a.lineStart ?? 0;
    const lineB = b.lineStart ?? 0;
    if (lineA !== lineB) return lineA - lineB;

    return a.fingerprint.localeCompare(b.fingerprint);
  });
}

function deduplicateLedger(items: readonly ScanFindingLedgerItem[]): Map<string, ScanFindingLedgerItem & { count: number }> {
  const map = new Map<string, ScanFindingLedgerItem & { count: number }>();
  for (const item of items) {
    const existing = map.get(item.fingerprint);
    if (!existing) {
      map.set(item.fingerprint, {
        ...item,
        severity: normalizeSeverity(item.severity),
        count: item.occurrence_count || 1,
      });
    } else {
      existing.count += item.occurrence_count || 1;
    }
  }
  return map;
}

function buildEmptySeverityDelta(): SeverityDelta {
  const empty = (): SeverityCountWithDelta => ({ current: 0, previous: 0, delta: 0 });
  return {
    critical: empty(),
    high: empty(),
    medium: empty(),
    low: empty(),
    unknown: empty(),
  };
}

/**
 * Pure function: Compares findings between two scans.
 * 
 * @param previousLedger Findings from the baseline/previous completed scan (null/empty on first scan)
 * @param currentLedger Findings from the current completed scan
 * @param history Historical metadata containing previously fixed fingerprints to detect REGRESSED findings
 * @param options Contextual options such as applied fix fingerprints
 */
export function diffScans(
  previousLedger: readonly ScanFindingLedgerItem[] | null | undefined,
  currentLedger: readonly ScanFindingLedgerItem[] | null | undefined,
  history?: DiffHistory | null,
  options?: DiffOptions | null
): ScanDiffResult {
  const rawPrevItems = previousLedger || [];
  const prevItems = rawPrevItems.filter((item) => item.status_in_scan !== 'fixed');
  const prevFixedItems = rawPrevItems.filter((item) => item.status_in_scan === 'fixed');
  const currItems = (currentLedger || []).filter((item) => item.status_in_scan !== 'fixed');

  const prevMap = deduplicateLedger(prevItems);
  const currMap = deduplicateLedger(currItems);

  const appliedFixSet = new Set<string>();
  if (options?.appliedFixFingerprints) {
    for (const fp of options.appliedFixFingerprints) {
      appliedFixSet.add(fp);
    }
  }
  if (options?.appliedFixes) {
    for (const f of options.appliedFixes) {
      if (f.fingerprint) appliedFixSet.add(f.fingerprint);
    }
  }

  const previouslyFixedSet = new Set<string>();
  if (history?.previouslyFixedFingerprints) {
    for (const fp of history.previouslyFixedFingerprints) {
      previouslyFixedSet.add(fp);
    }
  }
  for (const item of prevFixedItems) {
    previouslyFixedSet.add(item.fingerprint);
  }

  // Calculate Severity Deltas
  const bySeverity = buildEmptySeverityDelta();

  for (const item of prevMap.values()) {
    const s = normalizeSeverity(item.severity);
    bySeverity[s].previous += item.count;
  }
  for (const item of currMap.values()) {
    const s = normalizeSeverity(item.severity);
    bySeverity[s].current += item.count;
  }
  for (const key of Object.keys(bySeverity) as Array<keyof SeverityDelta>) {
    bySeverity[key].delta = bySeverity[key].current - bySeverity[key].previous;
  }

  const isBaseline = !previousLedger || previousLedger.length === 0;

  const newItems: DiffItem[] = [];
  const stillOpenItems: DiffItem[] = [];
  const fixedItems: DiffItem[] = [];
  const regressedItems: DiffItem[] = [];
  const movedItems: DiffItem[] = [];

  // Case A: First scan (Baseline)
  if (isBaseline) {
    for (const item of currMap.values()) {
      const diffItem: DiffItem = {
        fingerprint: item.fingerprint,
        ruleId: item.rule_id,
        title: item.title,
        severity: normalizeSeverity(item.severity),
        filePath: item.file_path || null,
        lineStart: item.line_start ?? null,
        previousLineStart: null,
        moved: false,
        status: 'new',
        resolutionType: null,
        resolvedByFixId: null,
        occurrenceCount: item.count,
      };
      newItems.push(diffItem);
    }

    const sortedNew = sortDiffItems(newItems);
    return {
      baseline: true,
      counts: {
        total: currMap.size,
        new: currMap.size,
        stillOpen: 0,
        fixed: 0,
        regressed: 0,
        moved: 0,
        fixedByAppliedFix: 0,
        noLongerDetected: 0,
      },
      bySeverity,
      new: sortedNew,
      stillOpen: [],
      fixed: [],
      regressed: [],
      moved: [],
      items: sortedNew,
    };
  }

  // Case B: Consecutive / Arbitrary comparison
  // 1. Current scan findings: NEW, REGRESSED, or STILL_OPEN
  for (const [fp, currItem] of currMap.entries()) {
    const prevItem = prevMap.get(fp);

    if (!prevItem) {
      // Not in previous scan
      const wasPreviouslyFixed = previouslyFixedSet.has(fp);
      const status: FindingStatusInScan = wasPreviouslyFixed ? 'regressed' : 'new';

      const diffItem: DiffItem = {
        fingerprint: fp,
        ruleId: currItem.rule_id,
        title: currItem.title,
        severity: normalizeSeverity(currItem.severity),
        filePath: currItem.file_path || null,
        lineStart: currItem.line_start ?? null,
        previousLineStart: null,
        moved: false,
        status,
        resolutionType: null,
        resolvedByFixId: null,
        occurrenceCount: currItem.count,
      };

      if (status === 'regressed') {
        regressedItems.push(diffItem);
      } else {
        newItems.push(diffItem);
      }
    } else {
      // In both scans => STILL_OPEN
      const lineMoved =
        prevItem.line_start !== null &&
        prevItem.line_start !== undefined &&
        currItem.line_start !== null &&
        currItem.line_start !== undefined &&
        prevItem.line_start !== currItem.line_start;

      const diffItem: DiffItem = {
        fingerprint: fp,
        ruleId: currItem.rule_id,
        title: currItem.title,
        severity: normalizeSeverity(currItem.severity),
        filePath: currItem.file_path || null,
        lineStart: currItem.line_start ?? null,
        previousLineStart: prevItem.line_start ?? null,
        moved: lineMoved,
        status: 'still_open',
        resolutionType: null,
        resolvedByFixId: null,
        occurrenceCount: currItem.count,
      };

      stillOpenItems.push(diffItem);
      if (lineMoved) {
        movedItems.push(diffItem);
      }
    }
  }

  // 2. Findings in previous scan but not current => FIXED
  let fixedByAppliedCount = 0;
  let noLongerDetectedCount = 0;

  for (const [fp, prevItem] of prevMap.entries()) {
    if (!currMap.has(fp)) {
      const isApplied = appliedFixSet.has(fp);
      const resolutionType: FindingResolutionType = isApplied
        ? 'fixed_by_applied_fix'
        : 'no_longer_detected';

      if (isApplied) {
        fixedByAppliedCount++;
      } else {
        noLongerDetectedCount++;
      }

      const diffItem: DiffItem = {
        fingerprint: fp,
        ruleId: prevItem.rule_id,
        title: prevItem.title,
        severity: normalizeSeverity(prevItem.severity),
        filePath: prevItem.file_path || null,
        lineStart: prevItem.line_start ?? null,
        previousLineStart: prevItem.line_start ?? null,
        moved: false,
        status: 'fixed',
        resolutionType,
        resolvedByFixId: prevItem.resolved_by_fix_id || null,
        occurrenceCount: prevItem.count,
      };

      fixedItems.push(diffItem);
    }
  }

  const sortedNew = sortDiffItems(newItems);
  const sortedStillOpen = sortDiffItems(stillOpenItems);
  const sortedFixed = sortDiffItems(fixedItems);
  const sortedRegressed = sortDiffItems(regressedItems);
  const sortedMoved = sortDiffItems(movedItems);

  const allItems = sortDiffItems([...newItems, ...regressedItems, ...stillOpenItems, ...fixedItems]);

  return {
    baseline: false,
    counts: {
      total: allItems.length,
      new: newItems.length,
      stillOpen: stillOpenItems.length,
      fixed: fixedItems.length,
      regressed: regressedItems.length,
      moved: movedItems.length,
      fixedByAppliedFix: fixedByAppliedCount,
      noLongerDetected: noLongerDetectedCount,
    },
    bySeverity,
    new: sortedNew,
    stillOpen: sortedStillOpen,
    fixed: sortedFixed,
    regressed: sortedRegressed,
    moved: sortedMoved,
    items: allItems,
  };
}
