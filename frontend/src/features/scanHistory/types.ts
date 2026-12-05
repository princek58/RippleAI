import type {
  Scan,
  ScanDiffResponse,
  DiffItem,
  FindingHistoryEntry,
  FindingStatusInScan,
  FindingResolutionType,
} from '../../../../shared/types.js';

export type {
  Scan,
  ScanDiffResponse,
  DiffItem,
  FindingHistoryEntry,
  FindingStatusInScan,
  FindingResolutionType,
};

export type DiffTab = 'new' | 'still_open' | 'fixed' | 'regressed';

export interface DiffBucketCounts {
  new: number;
  stillOpen: number;
  fixed: number;
  regressed: number;
}
