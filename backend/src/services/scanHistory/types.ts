import crypto from 'node:crypto';

export type FindingStatusInScan = 'new' | 'still_open' | 'fixed' | 'regressed';
export type FindingResolutionType = 'fixed_by_applied_fix' | 'no_longer_detected';

export interface FindingLike {
  rule_id: string;
  title: string;
  severity?: string;
  confidence?: string;
  file_path?: string | null;
  line_start?: number | null;
  line_end?: number | null;
  evidence_json?: string | null;
  evidence?: any;
  [key: string]: any;
}

export interface FingerprintResult {
  fingerprint: string;
  discriminantUsed: string;
  normalisedPath: string;
}

export interface ScanFindingLedgerItem {
  id?: string;
  scan_id?: string;
  project_id?: string;
  finding_id?: string | null;
  fingerprint: string;
  rule_id: string;
  title: string;
  severity: string;
  confidence?: string;
  file_path?: string | null;
  line_start?: number | null;
  line_end?: number | null;
  evidence_json?: string | null;
  status_in_scan?: FindingStatusInScan;
  resolution_type?: FindingResolutionType | null;
  resolved_by_fix_id?: string | null;
  created_at?: string;
  occurrence_count?: number;
}

export interface DiffOptions {
  appliedFixFingerprints?: string[] | Set<string>;
  appliedFixes?: Array<{ fingerprint?: string; fixId?: string }>;
}

export interface DiffHistory {
  previouslyFixedFingerprints?: string[] | Set<string>;
}

export interface DiffItem {
  fingerprint: string;
  ruleId: string;
  title: string;
  severity: string;
  filePath: string | null;
  lineStart: number | null;
  previousLineStart?: number | null;
  moved: boolean;
  status: FindingStatusInScan;
  resolutionType?: FindingResolutionType | null;
  resolvedByFixId?: string | null;
  occurrenceCount: number;
}

export interface DiffCounts {
  total: number;
  new: number;
  stillOpen: number;
  fixed: number;
  regressed: number;
  moved: number;
  fixedByAppliedFix: number;
  noLongerDetected: number;
}

export interface SeverityCountWithDelta {
  current: number;
  previous: number;
  delta: number;
}

export interface SeverityDelta {
  critical: SeverityCountWithDelta;
  high: SeverityCountWithDelta;
  medium: SeverityCountWithDelta;
  low: SeverityCountWithDelta;
  unknown: SeverityCountWithDelta;
}

export interface ScanDiffResult {
  baseline: boolean;
  counts: DiffCounts;
  bySeverity: SeverityDelta;
  new: DiffItem[];
  stillOpen: DiffItem[];
  fixed: DiffItem[];
  regressed: DiffItem[];
  moved: DiffItem[];
  items: DiffItem[];
}
