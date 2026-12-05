/**
 * backend/src/services/errors/types.ts
 *
 * Types for Error-to-Code mapping, correlation, grouping, and API contracts.
 */

import type { StackFrame } from './parseStackTrace.js';

export type MappingStatus = 'Detected' | 'Likely' | 'Unknown';

export interface MappedFrame {
  fn: string | null;
  rawPath: string;
  mappedPath: string | null;
  line: number | null;
  col: number | null;
  status: MappingStatus;
  candidates: string[];
}

export interface RelatedFinding {
  id: string;
  ruleId: string;
  severity: string;
  title: string;
  path: string;
  line: number | null;
  historyStatus?: string | null;
  distanceToErrorLine: number;
}

export interface ErrorHint {
  evidenceWord: string;
  hint: string;
}

export interface ErrorOrigin {
  frame: MappedFrame;
  status: MappingStatus;
  mappedPath: string | null;
  nodeId: string | null;
  dependentFileCount: number;
}

export interface AnalyzedErrorBlock {
  blockIndex: number;
  kind: string;
  errorType: string;
  message: string;
  origin: ErrorOrigin | null;
  callPath: MappedFrame[];
  unmappedFrames: StackFrame[];
  relatedFindings: RelatedFinding[];
  hints: ErrorHint[];
}

export interface SharedRoot {
  path: string;
  nodeId: string | null;
  evidencePaths: string[];
  reason: string;
}

export interface ErrorGroup {
  groupId: string;
  signature: string;
  reason: string;
  memberBlockIndexes: number[];
  origin: ErrorOrigin | null;
  sharedRoot: SharedRoot | null;
  relatedFindings: RelatedFinding[];
}

export interface ErrorAnalysisSummary {
  blocks: number;
  mapped: number;
  unknown: number;
  groups: number;
}

export interface ErrorAnalysisResult {
  blocks: AnalyzedErrorBlock[];
  groups: ErrorGroup[];
  summary: ErrorAnalysisSummary;
  explanation: string;
  truncated: boolean;
}
