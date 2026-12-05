export type NodeType =
  | 'project'
  | 'module'
  | 'frontend'
  | 'backend'
  | 'api'
  | 'database'
  | 'config'
  | 'test';

export type NodeLevel = 1 | 2 | 3;

export type EdgeRelation =
  | 'imports'
  | 'calls'
  | 'serves'
  | 'reads'
  | 'writes'
  | 'configures'
  | 'tests';

export type EdgeStatus = 'resolved' | 'possible' | 'unresolved';

export type FindingSeverity = 'critical' | 'high' | 'medium' | 'low' | 'unknown';

export type FindingConfidence = 'confirmed' | 'likely' | 'hypothesis';

export type FindingVerification =
  | 'not_tested'
  | 'reproduced'
  | 'fix_proposed'
  | 'fix_verified';

export type FixStatus = 'proposed' | 'approved' | 'rejected';

export type TestRunStatus = 'pass' | 'fail' | 'skipped' | 'not_run';

export interface Project {
  id: string;
  name: string;
  created_at: string;
  size_bytes: number;
  file_count: number;
  languages: string[];
  last_scan_at: string | null;
  isPublic?: boolean;
}

export interface ScanFindingCounts {
  total: number;
  bySeverity: {
    critical: number;
    high: number;
    medium: number;
    low: number;
  };
  new: number;
  stillOpen: number;
  fixed: number;
  regressed: number;
}

export type FindingStatusInScan = 'new' | 'still_open' | 'fixed' | 'regressed';
export type FindingResolutionType = 'fixed_by_applied_fix' | 'no_longer_detected';

export interface FindingHistoryEntry {
  scanId: string;
  startedAt: string;
  status: FindingStatusInScan;
  severity: string;
  line: number | null;
  resolutionType: FindingResolutionType | null;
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

export interface ScanDiffResponse extends ScanDiffResult {
  fromScanId: string | null;
  toScanId: string;
}

export interface Scan {
  id: string;
  project_id: string;
  started_at: string;
  finished_at: string | null;
  status: string;
  files_total: number;
  files_skipped: number;
  notes: string | null;
  counts?: ScanFindingCounts | null;
}

export interface Node {
  id: string;
  project_id: string;
  scan_id: string;
  type: NodeType;
  level: NodeLevel;
  parent_id: string | null;
  label: string;
  path: string;
  line_start: number | null;
  line_end: number | null;
  language: string | null;
  meta_json: string | null;
}

export interface Edge {
  id: string;
  project_id: string;
  scan_id: string;
  source_id: string;
  target_id: string;
  relation: EdgeRelation;
  status: EdgeStatus;
  confidence: FindingConfidence;
  evidence_json: string | null;
}

export interface FindingEvidenceItem {
  file?: string;
  line_start?: number;
  line_end?: number;
  specifier?: string;
  pattern?: string;
  [key: string]: unknown;
}

export interface FindingNode {
  id: string;
  label: string;
  type: NodeType | string;
  path: string;
}

export interface Finding {
  id: string;
  project_id: string;
  scan_id: string;
  rule_id: string;
  title: string;
  summary: string;
  severity: FindingSeverity;
  confidence: FindingConfidence;
  verification: FindingVerification;
  evidence: FindingEvidenceItem[];
  node_ids: string[];
  likely_cause: string | null;
  not_confirmed: string | null;
  created_at: string;
  evidence_json?: string | null;
  node_ids_json?: string | null;
  fingerprint?: string;
  historyStatus?: FindingStatusInScan | null;
  moved?: boolean;
}

export interface FindingDetailData extends Finding {
  nodes: FindingNode[];
}

export interface PaginatedFindings {
  items: Finding[];
  page: number;
  pageSize: number;
  total: number;
}

export interface FindingsQueryParams {
  severity?: FindingSeverity;
  confidence?: FindingConfidence;
  verification?: FindingVerification;
  rule_id?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface Fix {
  id: string;
  finding_id: string;
  diff_text: string;
  files: string[];
  status: FixStatus;
  approved_at: string | null;
  patch_path?: string | null;
}

export interface ProjectFixItem {
  id: string;
  finding_id: string;
  finding_title: string;
  finding_severity: FindingSeverity;
  diff_text: string;
  files: string[];
  status: FixStatus;
  approved_at: string | null;
  patch_path: string | null;
}

export interface ProjectFixesResult {
  items: ProjectFixItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface TestRun {
  id: string;
  project_id: string;
  scan_id?: string | null;
  name: string;
  status: TestRunStatus;
  created_at?: string | null;
}

export interface Report {
  id: string;
  project_id: string;
  created_at: string;
  markdown: string;
}

export interface ReportListItem {
  id: string;
  project_id: string;
  created_at: string;
}

export interface PaginatedReportsResult {
  items: ReportListItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ProjectSummary {
  lastScan: {
    finished_at: string | null;
    status: string;
  } | null;
  counts: {
    nodes: number;
    edges: number;
    unresolvedEdges: number;
    files: number;
  };
  kpi: {
    openFindings: number;
    criticalPlusHigh: number;
    fixesPendingApproval: number;
    verifiedFixes: number;
  };
  bySeverity: {
    critical: number;
    high: number;
    medium: number;
    low: number;
    unknown: number;
  };
  byConfidence: {
    confirmed: number;
    likely: number;
    hypothesis: number;
  };
  byVerification: {
    not_tested: number;
    reproduced: number;
    fix_proposed: number;
    fix_verified: number;
  };
  affectedModules: Array<{
    moduleId: string;
    label: string;
    findingCount: number;
    maxSeverity: FindingSeverity | null;
  }>;
}

export interface GraphNode extends Node {
  findingCount?: number;
  maxSeverity?: FindingSeverity | null;
  focused?: boolean;
}

export interface GraphCluster {
  id: string;
  label: string;
  count: number;
  sample_node_ids?: string[];
}

export interface GraphEdge extends Edge {
  count?: number;
  derived?: boolean;
  evidence?: Record<string, unknown> | null;
}

export interface GraphResponseData {
  nodes: GraphNode[];
  edges: GraphEdge[];
  clusters: GraphCluster[];
  shown: number;
  total: number;
  level: NodeLevel;
  focus: string | null;
}

export interface NodeDetailsEdge {
  id: string;
  relation: EdgeRelation;
  status: EdgeStatus;
  confidence: FindingConfidence;
  evidence?: Record<string, unknown> | null;
  otherNode: {
    id: string;
    label: string;
    type: NodeType;
    path: string;
  };
}

export interface NodeDetailsData {
  node: GraphNode;
  parentModule: {
    id: string;
    label: string;
    path: string;
  } | null;
  incomingEdges: NodeDetailsEdge[];
  outgoingEdges: NodeDetailsEdge[];
  lineRange: {
    start: number | null;
    end: number | null;
  } | null;
  relatedFindings: Array<{
    id: string;
    title: string;
    severity: FindingSeverity;
    confidence: FindingConfidence;
    verification: FindingVerification;
  }>;
}

export interface GraphSearchResponseData {
  items: GraphNode[];
  total: number;
}

export interface GraphSearchParams {
  q?: string;
  type?: NodeType;
  severity?: FindingSeverity;
  verification?: FindingVerification;
  limit?: number;
  offset?: number;
}

export interface ApiResponse<T> {
  data: T | null;
  error: string | null;
}

export interface ApiError {
  data: null;
  error: string;
}

export type ImpactCertainty = 'proven' | 'possible';

export interface ImpactVia {
  relation: EdgeRelation;
  status: EdgeStatus;
}

export interface ImpactStartNode {
  id: string;
  label: string;
  type: NodeType;
  path: string;
  module: string | null;
}

export interface ImpactAffectedNode {
  id: string;
  label: string;
  type: NodeType;
  path: string;
  module: string | null;
  distance: number;
  certainty: ImpactCertainty;
  via: ImpactVia;
}

export interface ImpactCounts {
  files: number;
  api_endpoints: number;
  config: number;
  tests: number;
  modules: number;
}

export interface ImpactByModule {
  module: string;
  count: number;
}

export interface ImpactTestReviewNode {
  id: string;
  label: string;
  path: string;
  distance: number;
  certainty: ImpactCertainty;
  note: string;
}

export interface ImpactResult {
  start: ImpactStartNode;
  affected: ImpactAffectedNode[];
  counts: ImpactCounts;
  by_module: ImpactByModule[];
  tests_to_review: ImpactTestReviewNode[];
  truncated: boolean;
  unresolved_nearby: number;
  notes: string[];
  explanation?: string;
}

export interface ProjectModuleItem {
  id: string;
  label: string;
  fileCount: number;
  otherNodeCount?: number;
  directDependentsCount: number;
  directDependenciesCount: number;
}

export interface ModuleEvidencePair {
  dependentPath: string;
  dependencyPath: string;
  relation: string;
  line?: number | null;
}

export interface ModuleImpactRoundModule {
  id: string;
  label: string;
  fileCount: number;
  evidence: ModuleEvidencePair[];
}

export interface ModuleImpactRound {
  round: number;
  modules: ModuleImpactRoundModule[];
}

export interface ModuleImpactResult {
  module: { id: string; label: string; fileCount: number };
  rounds: ModuleImpactRound[];
  possible: ModuleImpactRoundModule[];
  totals: {
    modules: number;
    files: number;
  };
  direction: string;
  explanation?: string;
}

export type AIScreen =
  | 'overview'
  | 'projects'
  | 'graph'
  | 'investigations'
  | 'fixes'
  | 'tests'
  | 'reports'
  | 'landing'
  | 'general';

export interface ProjectAISettings {
  ai_enabled: boolean;
  share_code: boolean;
  consent_version: string | null;
  current_consent_version: string;
  consent_text: string;
}

export interface AIStatusData {
  configured: boolean;
  provider: string;
  model: string | null;
}

export interface AIChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface AIChatRequest {
  message: string;
  screen: AIScreen;
  finding_id?: string;
  node_id?: string;
  fix_id?: string;
  report_id?: string;
  history?: AIChatMessage[];
  lang?: 'en' | 'hi';
}

export interface AIChatResponseData {
  text: string;
  source: 'gemini' | 'openai' | 'ai' | 'saved';
  provider: string;
  model: string;
}

// ---------------------------------------------------------------------------
// Project Tour Types
// ---------------------------------------------------------------------------

export type Confidence = 'Detected' | 'Likely' | 'Unknown';
export type TourConfidence = Confidence;

export interface TourLanguageItem {
  name: string;
  fileCount: number;
  percentage: number;
}

export interface TourFrameworkItem {
  name: string;
  version?: string;
  confidence: Confidence;
  evidence: string;
}

export type TourLibraryCategory =
  | 'frontend'
  | 'backend'
  | 'database'
  | 'testing'
  | 'utility';

export interface TourLibraryItem {
  name: string;
  category: TourLibraryCategory;
  version?: string;
}

export type TourEntrypointRole = 'server' | 'client_root' | 'config';

export interface TourEntrypointItem {
  path: string;
  role: TourEntrypointRole;
  confidence?: Confidence;
  evidence?: string;
}

export interface TourScriptItem {
  name: string;
  command: string;
}

export interface TourEnvVariable {
  name: string;
  readBy: string[];
  declaredInTemplate: boolean;
  source?: 'template' | 'code';
  templateNote?: string;
}

export interface TourTopFinding {
  type: string;
  severity: string;
  path: string;
  title: string;
}

export interface TourInventory {
  languages: TourLanguageItem[];
  frameworks: TourFrameworkItem[];
  libraries: TourLibraryItem[];
  entrypoints: TourEntrypointItem[];
  scripts: TourScriptItem[];
  configFiles?: string[];
  envVariables?: TourEnvVariable[];
  note?: string;
}

export interface TourPattern {
  id: string;
  name: string;
  confidence: Confidence;
  evidence: string[];
  description: string;
}

// ---------------------------------------------------------------------------
// Request Journey Types
// ---------------------------------------------------------------------------

export type JourneyStepType =
  | 'client_component'
  | 'api_endpoint'
  | 'route_handler'
  | 'server_mount'
  | 'service'
  | 'model'
  | 'database'
  | 'config';

export interface JourneyStep {
  stepIndex: number;
  type: JourneyStepType;
  nodeId?: string;
  label: string;
  path: string;
  line?: number;
  relationToNext?: string;
  confidence: Confidence;
  callers?: string[];
  originStripped?: string;
}

export interface RequestJourneyDatabaseAccess {
  detected: boolean;
  modelPath?: string;
  confidence: Confidence;
  note: string;
}

export interface RequestJourney {
  id: string;
  title: string;
  method: string;
  endpoint: string;
  fullPath?: string;
  confidenceReason?: string;
  findingId?: string;
  steps: JourneyStep[];
  databaseAccess: RequestJourneyDatabaseAccess;
  unresolvedNotes: string[];
  confidence?: Confidence;
  foundBy?: 'graph' | 'source';
  duplicateMounts?: string[];
}

export interface TourSkippedRoute {
  method: string;
  path: string;
  handlerFile: string;
  reason: string;
}

export interface RequestJourneysResult {
  journeys: RequestJourney[];
  brokenCalls: RequestJourney[];
  totalJourneys?: number;
  skipped: { endpoint: string; reason: string }[];
  skippedRoutes?: TourSkippedRoute[];
  resolvedClientCalls?: ResolvedClientCall[];
  journeysTruncated?: { total: number; shown: number };
}

// ---------------------------------------------------------------------------
// Project Tour Response Types
// ---------------------------------------------------------------------------

export interface TourArchitectureStyle {
  name: string;
  confidence: Confidence;
  evidence: string[];
}

export interface TourArchitectureModule {
  id: string;
  label: string;
  fileCount: number;
  role?: string;
  confidence: Confidence;
}

export interface TourArchitectureConnection {
  from: string;
  to: string;
  relation: string;
  count: number;
  kind?: 'import' | 'http';
}

export interface ResolvedClientCall {
  callerFile: string;
  line: number;
  method: string;
  urlPattern: string;
  matchedEndpoint?: string;
  confidence: Confidence;
  via: 'direct' | 'axios-instance' | 'wrapper-function' | 'rtk-query';
  hasEnvOrUnknownBase?: boolean;
  originStripped?: string;
}

export interface TourArchitecture {
  style: TourArchitectureStyle;
  modules: TourArchitectureModule[];
  connections: TourArchitectureConnection[];
}

export interface TourFindingsSummary {
  total: number;
  bySeverity: {
    high: number;
    medium: number;
    low: number;
    critical?: number;
  };
}

export interface TourWalkthrough {
  isAiGenerated: boolean;
  headline: string;
  narrativeMarkdown: string;
  whatWasNotChecked: string[];
}

export interface ProjectTourResponse {
  projectId: string;
  scanId: string;
  generatedAt: string;
  provenance: 'read_not_run';
  inventory: TourInventory;
  architecture: TourArchitecture;
  requestJourneys: RequestJourney[];
  brokenCalls: RequestJourney[];
  skippedRoutes: TourSkippedRoute[];
  resolvedClientCalls?: ResolvedClientCall[];
  patterns: TourPattern[];
  findingsSummary: TourFindingsSummary;
  envVariables: TourEnvVariable[];
  topFindings: TourTopFinding[];
  walkthrough: TourWalkthrough;
  journeysTruncated?: { total: number; shown: number };
}

// ---------------------------------------------------------------------------
// AI Tour Narrative Types
// ---------------------------------------------------------------------------

export type TourNarrativeLang = 'en' | 'hi';

export type TourNarrativeFallbackReason =
  | 'AI_NOT_CONFIGURED'
  | 'AI_DISABLED'
  | 'AI_RATE_LIMITED'
  | 'AI_QUOTA_EXHAUSTED'
  | 'AI_UNAVAILABLE'
  | 'AI_TIMEOUT'
  | 'VALIDATION_FAILED';

export interface TourNarrativeResponse {
  projectId: string;
  scanId: string;
  lang: TourNarrativeLang;
  isAiGenerated: boolean;
  provider?: string;
  headline: string;
  narrativeMarkdown: string;
  whatWasNotChecked: string[];
  fallbackReason?: TourNarrativeFallbackReason | string;
  cached: boolean;
  generatedAt: string;
}

// ---------------------------------------------------------------------------
// Error-to-Code Analysis Types
// ---------------------------------------------------------------------------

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

export interface StackFrameItem {
  fn: string | null;
  rawPath: string;
  line: number | null;
  col: number | null;
  isNodeModules: boolean;
  isInternal: boolean;
  async?: boolean;
}

export interface AnalyzedErrorBlock {
  blockIndex: number;
  kind: string;
  errorType: string;
  message: string;
  origin: ErrorOrigin | null;
  callPath: MappedFrame[];
  unmappedFrames: StackFrameItem[];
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





