/**
 * backend/src/services/errors/mapErrorToProject.ts
 *
 * Pure path normalization, suffix matching, origin extraction,
 * related findings correlation, and keyword hints for JS/TS stack traces.
 */

import type { StackFrame, ErrorBlock } from './parseStackTrace.js';
import type {
  MappingStatus,
  MappedFrame,
  RelatedFinding,
  ErrorHint,
  ErrorOrigin,
  AnalyzedErrorBlock,
} from './types.js';

export interface FindingEntity {
  id: string;
  rule_id: string;
  severity: string;
  title: string;
  path: string;
  line: number | null;
  history_status?: string | null;
}

export interface NodeEntity {
  id: string;
  type: string;
  label: string;
  path?: string | null;
}

export interface EdgeEntity {
  id: string;
  source_id: string;
  target_id: string;
  relation: string;
  status: string;
}

/**
 * Normalizes a path into forward-slash separated path segments without drive letters,
 * schemes, or query parameters.
 */
export function getPathSegments(rawPath: string): string[] {
  if (!rawPath) return [];
  let p = rawPath.replace(/\\/g, '/').trim();

  // Strip file:/// or http://host/ or webpack:///
  p = p.replace(/^(?:file:\/\/\/|https?:\/\/[^/]+\/|webpack(?:-internal)?:\/\/\/(?:\.\/)?)/, '');

  // Strip Windows drive letter (e.g. C:/ or /C:/)
  p = p.replace(/^\/?[a-zA-Z]:\//, '');

  // Strip leading slashes or dot-slashes
  p = p.replace(/^(\.\/|\/)+/, '');

  return p.split('/').filter(Boolean);
}

/**
 * Matches a raw frame path against project files by longest common suffix.
 */
export function matchPathToProject(
  rawPath: string,
  projectFiles: string[]
): { status: MappingStatus; mappedPath: string | null; candidates: string[] } {
  if (!rawPath || projectFiles.length === 0) {
    return { status: 'Unknown', mappedPath: null, candidates: [] };
  }

  const frameSegments = getPathSegments(rawPath);
  if (frameSegments.length === 0) {
    return { status: 'Unknown', mappedPath: null, candidates: [] };
  }

  const scored: Array<{ path: string; matchLength: number }> = [];

  for (const projPath of projectFiles) {
    const projSegments = getPathSegments(projPath);
    let matchLen = 0;
    const minLen = Math.min(frameSegments.length, projSegments.length);

    for (let i = 1; i <= minLen; i++) {
      const fSeg = frameSegments[frameSegments.length - i].toLowerCase();
      const pSeg = projSegments[projSegments.length - i].toLowerCase();
      if (fSeg === pSeg) {
        matchLen++;
      } else {
        break;
      }
    }

    if (matchLen > 0) {
      scored.push({ path: projPath, matchLength: matchLen });
    }
  }

  if (scored.length === 0) {
    return { status: 'Unknown', mappedPath: null, candidates: [] };
  }

  // Sort by matchLength desc, then path asc
  scored.sort((a, b) => b.matchLength - a.matchLength || a.path.localeCompare(b.path));
  const maxScore = scored[0].matchLength;
  const bestCandidates = scored.filter((s) => s.matchLength === maxScore);

  // If matchLength >= 2 and unique: Detected
  if (maxScore >= 2 && bestCandidates.length === 1) {
    return {
      status: 'Detected',
      mappedPath: bestCandidates[0].path,
      candidates: [bestCandidates[0].path],
    };
  }

  // If matchLength >= 2 but multiple candidates: Likely with candidates
  if (maxScore >= 2 && bestCandidates.length > 1) {
    return {
      status: 'Likely',
      mappedPath: bestCandidates[0].path,
      candidates: bestCandidates.slice(0, 5).map((c) => c.path),
    };
  }

  // If matchLength === 1 (basename match only): Likely
  return {
    status: 'Likely',
    mappedPath: bestCandidates[0].path,
    candidates: bestCandidates.slice(0, 5).map((c) => c.path),
  };
}

/**
 * Computes dependent file count for a node in the dependency graph (who depends on this file).
 */
export function computeDependentFilesCount(
  nodeId: string | null,
  nodes: NodeEntity[],
  edges: EdgeEntity[]
): number {
  if (!nodeId) return 0;

  // Build reverse adjacency: dependency (target_id) -> dependents (source_id)
  const rev = new Map<string, Set<string>>();
  for (const e of edges) {
    if (e.status === 'resolved' || e.status === 'proven') {
      if (!rev.has(e.target_id)) rev.set(e.target_id, new Set());
      rev.get(e.target_id)!.add(e.source_id);
    }
  }

  const visited = new Set<string>();
  const queue = [nodeId];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const dependents = rev.get(curr) || new Set();
    for (const dep of dependents) {
      if (!visited.has(dep) && dep !== nodeId) {
        visited.add(dep);
        queue.push(dep);
      }
    }
  }

  // Count how many visited nodes are file-like nodes
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  let fileCount = 0;
  for (const depId of visited) {
    const n = nodeMap.get(depId);
    if (n && n.type !== 'api' && n.type !== 'endpoint' && n.type !== 'env') {
      fileCount++;
    }
  }

  return fileCount;
}

/**
 * Extracts keyword hints from error block message and type.
 */
export function extractHints(
  errorType: string,
  message: string,
  originPath: string | null,
  findings: FindingEntity[]
): ErrorHint[] {
  const hints: ErrorHint[] = [];
  const fullText = `${errorType}: ${message}`.toLowerCase();

  // 1. Missing module / import
  if (
    fullText.includes('cannot find module') ||
    fullText.includes('module_not_found') ||
    fullText.includes('err_module_not_found')
  ) {
    hints.push({
      evidenceWord: 'Cannot find module',
      hint: 'relates to broken_import findings',
    });
  }

  // 2. Undefined variable / env variable
  if (
    fullText.includes('is not defined') ||
    fullText.includes('process.env') ||
    fullText.includes('undefined')
  ) {
    if (
      fullText.includes('is not defined') ||
      fullText.includes('process.env') ||
      fullText.includes('undeclared')
    ) {
      hints.push({
        evidenceWord: 'is not defined',
        hint: 'relates to env_undeclared findings',
      });
    }
  }

  // 3. Network / HTTP / Endpoint unmatched call
  if (
    fullText.includes('econnrefused') ||
    fullText.includes('404') ||
    fullText.includes('network error') ||
    fullText.includes('failed to fetch')
  ) {
    hints.push({
      evidenceWord: 'Network Error',
      hint: 'relates to api_unmatched_call findings',
    });
  }

  // 4. Cannot read properties of undefined -> explicitly no hint
  if (fullText.includes('cannot read properties of undefined') || fullText.includes('cannot read property')) {
    hints.push({
      evidenceWord: 'Cannot read properties of undefined',
      hint: 'no hint',
    });
  }

  // 5. Circular import hints
  if (
    fullText.includes('before initialization') ||
    fullText.includes('is not a constructor')
  ) {
    const originHasCircularFinding = originPath
      ? findings.some(
          (f) =>
            f.rule_id === 'circular_dependency' &&
            f.path.toLowerCase() === originPath.toLowerCase()
        )
      : false;

    if (originHasCircularFinding) {
      hints.push({
        evidenceWord: 'Cannot access before initialization',
        hint: 'relates to circular_dependency findings',
      });
    }
  }

  return hints;
}

/**
 * Correlates project findings with mapped files, sorted by proximity to error line.
 */
export function correlateFindings(
  mappedPath: string,
  errorLine: number | null,
  findings: FindingEntity[]
): RelatedFinding[] {
  const normTarget = mappedPath.toLowerCase();
  const fileFindings = findings.filter((f) => f.path.toLowerCase() === normTarget);

  const related: RelatedFinding[] = fileFindings.map((f) => {
    const distance = errorLine && f.line !== null ? Math.abs(f.line - errorLine) : 999999;
    return {
      id: f.id,
      ruleId: f.rule_id,
      severity: f.severity,
      title: f.title,
      path: f.path,
      line: f.line,
      historyStatus: f.history_status || null,
      distanceToErrorLine: distance,
    };
  });

  // Sort: same line first (distance === 0), then within 3 lines, then rest
  related.sort((a, b) => a.distanceToErrorLine - b.distanceToErrorLine || a.ruleId.localeCompare(b.ruleId));
  return related;
}

/**
 * Maps parsed error blocks to project files, finds origins, call paths,
 * related findings, and dependent node counts.
 */
export function mapErrorBlocksToProject(
  blocks: ErrorBlock[],
  projectFiles: string[],
  nodes: NodeEntity[],
  edges: EdgeEntity[],
  findings: FindingEntity[]
): AnalyzedErrorBlock[] {
  const nodeByPath = new Map<string, NodeEntity>();
  for (const n of nodes) {
    if (n.path) {
      nodeByPath.set(n.path.toLowerCase(), n);
    }
  }

  return blocks.map((block, blockIndex) => {
    const mappedFrames: MappedFrame[] = [];
    const unmappedFrames: StackFrame[] = [];

    for (const frame of block.frames) {
      if (frame.isNodeModules || frame.isInternal) {
        unmappedFrames.push(frame);
        continue;
      }

      const match = matchPathToProject(frame.rawPath, projectFiles);
      if (match.status === 'Detected' || match.status === 'Likely') {
        mappedFrames.push({
          fn: frame.fn,
          rawPath: frame.rawPath,
          mappedPath: match.mappedPath,
          line: frame.line,
          col: frame.col,
          status: match.status,
          candidates: match.candidates,
        });
      } else {
        unmappedFrames.push(frame);
      }
    }

    let origin: ErrorOrigin | null = null;
    let callPath: MappedFrame[] = [];

    if (mappedFrames.length > 0) {
      const topFrame = mappedFrames[0];
      const node = topFrame.mappedPath ? nodeByPath.get(topFrame.mappedPath.toLowerCase()) : null;
      const nodeId = node ? node.id : null;
      const dependentFileCount = computeDependentFilesCount(nodeId, nodes, edges);

      origin = {
        frame: topFrame,
        status: topFrame.status,
        mappedPath: topFrame.mappedPath,
        nodeId,
        dependentFileCount,
      };
      callPath = mappedFrames.slice(1);
    } else if (block.frames.length > 0) {
      // First frame unknown
      const first = block.frames[0];
      origin = {
        frame: {
          fn: first.fn,
          rawPath: first.rawPath,
          mappedPath: null,
          line: first.line,
          col: first.col,
          status: 'Unknown',
          candidates: [],
        },
        status: 'Unknown',
        mappedPath: null,
        nodeId: null,
        dependentFileCount: 0,
      };
    }

    const relatedFindings: RelatedFinding[] = [];
    if (origin && origin.mappedPath) {
      relatedFindings.push(...correlateFindings(origin.mappedPath, origin.frame.line, findings));
    }

    const hints = extractHints(block.errorType, block.message, origin?.mappedPath || null, findings);

    return {
      blockIndex,
      kind: block.kind,
      errorType: block.errorType,
      message: block.message,
      origin,
      callPath,
      unmappedFrames,
      relatedFindings,
      hints,
    };
  });
}
