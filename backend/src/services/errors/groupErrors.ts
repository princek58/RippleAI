/**
 * backend/src/services/errors/groupErrors.ts
 *
 * Deterministic root-cause grouping and offline English/Hinglish explanations
 * for Error-to-Code analysis.
 */

import type {
  AnalyzedErrorBlock,
  ErrorGroup,
  SharedRoot,
  RelatedFinding,
  ErrorAnalysisSummary,
} from './types.js';
import type { NodeEntity, EdgeEntity } from './mapErrorToProject.js';

/**
 * Normalizes an error message into an invariant signature placeholder pattern.
 */
export function computeErrorSignature(errorType: string, message: string): string {
  if (!message) return errorType || 'Error';

  let norm = message;
  // Replace UUIDs
  norm = norm.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '{UUID}');
  // Replace hex strings >= 16 chars
  norm = norm.replace(/\b[0-9a-fA-F]{16,}\b/g, '{HEX}');
  // Replace quoted strings '...' or "..." or `...`
  norm = norm.replace(/(["'`]).*?\1/g, '{STR}');
  // Replace numbers
  norm = norm.replace(/\b\d+\b/g, '{N}');
  // Replace file paths (/... or C:\...)
  norm = norm.replace(/(?:[a-zA-Z]:[\\/]|(?:\/[a-zA-Z0-9._-]+)+)[\\/][a-zA-Z0-9._-]+/g, '{PATH}');
  // Collapse whitespace
  norm = norm.replace(/\s+/g, ' ').trim();

  return `${errorType}: ${norm}`;
}

/**
 * Finds all upstream dependencies of a file within maxRounds (default 3) in the resolved dependency graph.
 * Returns map of upstreamPath -> { distance, pathTrace }
 */
export function findUpstreamDependencies(
  startFilePath: string,
  nodes: NodeEntity[],
  edges: EdgeEntity[],
  maxRounds = 3
): Map<string, { distance: number; trace: string[] }> {
  const result = new Map<string, { distance: number; trace: string[] }>();
  if (!startFilePath) return result;

  const nodeByPath = new Map<string, NodeEntity>();
  const pathByNodeId = new Map<string, string>();
  for (const n of nodes) {
    if (n.path) {
      const lower = n.path.toLowerCase();
      nodeByPath.set(lower, n);
      pathByNodeId.set(n.id, n.path);
    }
  }

  const startNode = nodeByPath.get(startFilePath.toLowerCase());
  if (!startNode) return result;

  // Forward adjacency: who does source import/depend on? source_id -> target_id (dependency)
  const fwd = new Map<string, Set<string>>();
  for (const e of edges) {
    if (e.status === 'resolved' || e.status === 'proven') {
      if (!fwd.has(e.source_id)) fwd.set(e.source_id, new Set());
      fwd.get(e.source_id)!.add(e.target_id);
    }
  }

  // BFS search up to maxRounds
  interface QueueItem {
    nodeId: string;
    round: number;
    trace: string[];
  }

  const visited = new Set<string>([startNode.id]);
  const queue: QueueItem[] = [{ nodeId: startNode.id, round: 0, trace: [startFilePath] }];

  while (queue.length > 0) {
    const { nodeId, round, trace } = queue.shift()!;
    if (round >= maxRounds) continue;

    const deps = fwd.get(nodeId) || new Set();
    for (const depId of deps) {
      if (!visited.has(depId)) {
        visited.add(depId);
        const depPath = pathByNodeId.get(depId);
        if (depPath) {
          const nextTrace = [...trace, depPath];
          result.set(depPath.toLowerCase(), { distance: round + 1, trace: nextTrace });
          queue.push({ nodeId: depId, round: round + 1, trace: nextTrace });
        }
      }
    }
  }

  return result;
}

/**
 * Finds a shared upstream dependency within 3 rounds between two project files.
 */
export function findSharedRoot(
  pathA: string,
  pathB: string,
  nodes: NodeEntity[],
  edges: EdgeEntity[],
  maxRounds = 3
): { sharedRootPath: string; evidencePaths: string[] } | null {
  if (!pathA || !pathB || pathA.toLowerCase() === pathB.toLowerCase()) return null;

  const depsA = findUpstreamDependencies(pathA, nodes, edges, maxRounds);
  const depsB = findUpstreamDependencies(pathB, nodes, edges, maxRounds);

  // Find intersection of upstream dependencies
  const commonCandidates: Array<{ path: string; totalDist: number; evidence: string[] }> = [];

  for (const [depLower, infoA] of depsA.entries()) {
    if (depsB.has(depLower)) {
      const infoB = depsB.get(depLower)!;
      const totalDist = infoA.distance + infoB.distance;
      const combinedTrace = Array.from(new Set([...infoA.trace, ...infoB.trace]));
      commonCandidates.push({
        path: infoA.trace[infoA.trace.length - 1], // exact casing
        totalDist,
        evidence: combinedTrace,
      });
    }
  }

  if (commonCandidates.length === 0) return null;

  // Pick closest shared root (minimum total distance, then alphabetical)
  commonCandidates.sort((a, b) => a.totalDist - b.totalDist || a.path.localeCompare(b.path));
  return {
    sharedRootPath: commonCandidates[0].path,
    evidencePaths: commonCandidates[0].evidence,
  };
}

/**
 * Groups analyzed error blocks by signature and shared dependency root causes.
 */
export function groupErrorBlocks(
  blocks: AnalyzedErrorBlock[],
  nodes: NodeEntity[],
  edges: EdgeEntity[]
): ErrorGroup[] {
  if (blocks.length === 0) return [];

  // 1. Initial signature grouping: signature + origin path
  interface InitialGroup {
    signature: string;
    originPath: string | null;
    blocks: AnalyzedErrorBlock[];
  }

  const initialGroups = new Map<string, InitialGroup>();
  for (const b of blocks) {
    const sig = computeErrorSignature(b.errorType, b.message);
    const originPath = b.origin?.mappedPath || (b.origin ? 'unknown' : 'none');
    const key = `${sig}::${originPath}`;

    if (!initialGroups.has(key)) {
      initialGroups.set(key, { signature: sig, originPath: b.origin?.mappedPath || null, blocks: [] });
    }
    initialGroups.get(key)!.blocks.push(b);
  }

  // 2. Dependency tree merging: merge groups whose origin files share an upstream root within 3 rounds
  const groupList: Array<{
    signature: string;
    originPath: string | null;
    blocks: AnalyzedErrorBlock[];
    sharedRoot: SharedRoot | null;
    reason: string;
  }> = [];

  for (const g of initialGroups.values()) {
    groupList.push({
      signature: g.signature,
      originPath: g.originPath,
      blocks: g.blocks,
      sharedRoot: null,
      reason: 'same message, same file',
    });
  }

  // Attempt merge across groups with different origin files
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < groupList.length; i++) {
      for (let j = i + 1; j < groupList.length; j++) {
        const gA = groupList[i];
        const gB = groupList[j];

        if (gA.originPath && gB.originPath && gA.originPath !== gB.originPath) {
          const common = findSharedRoot(gA.originPath, gB.originPath, nodes, edges, 3);
          if (common) {
            // Merge gB into gA
            gA.blocks.push(...gB.blocks);
            gA.sharedRoot = {
              path: common.sharedRootPath,
              nodeId: null,
              evidencePaths: common.evidencePaths,
              reason: `different files that both depend on ${common.sharedRootPath}`,
            };
            gA.reason = `different files that both depend on ${common.sharedRootPath}`;
            groupList.splice(j, 1);
            merged = true;
            break;
          }
        }
      }
      if (merged) break;
    }
  }

  // 3. Format final groups
  const finalGroups: ErrorGroup[] = groupList.map((g, idx) => {
    const memberIndexes = g.blocks.map((b) => b.blockIndex).sort((a, b) => a - b);
    const firstBlock = g.blocks[0];

    // Union related findings across all member blocks (deduplicated by finding id)
    const findingsMap = new Map<string, RelatedFinding>();
    for (const b of g.blocks) {
      for (const f of b.relatedFindings) {
        if (!findingsMap.has(f.id)) {
          findingsMap.set(f.id, f);
        }
      }
    }
    const unionFindings = Array.from(findingsMap.values()).sort(
      (a, b) => a.distanceToErrorLine - b.distanceToErrorLine || a.ruleId.localeCompare(b.ruleId)
    );

    return {
      groupId: `group-${idx + 1}`,
      signature: g.signature,
      reason: g.reason,
      memberBlockIndexes: memberIndexes,
      origin: firstBlock.origin,
      sharedRoot: g.sharedRoot,
      relatedFindings: unionFindings,
    };
  });

  // Sort groups by size desc, then signature asc
  finalGroups.sort(
    (a, b) => b.memberBlockIndexes.length - a.memberBlockIndexes.length || a.signature.localeCompare(b.signature)
  );

  return finalGroups;
}

/**
 * Builds offline deterministic English and Hinglish explanations from analysis results.
 */
export function buildErrorExplanation(
  blocks: AnalyzedErrorBlock[],
  groups: ErrorGroup[],
  lang: 'en' | 'hi' = 'en'
): string {
  if (blocks.length === 0) {
    return lang === 'hi'
      ? 'Koi error trace detect nahi hua. Ye static padhai hai, code chalaya nahi gaya.'
      : 'No error trace detected. This is static analysis, code was not run.';
  }

  const mappedCount = blocks.filter((b) => b.origin?.status === 'Detected' || b.origin?.status === 'Likely').length;
  const unknownCount = blocks.length - mappedCount;

  if (lang === 'hi') {
    const parts: string[] = [];
    parts.push(`Error analysis: ${blocks.length} error(s) mile, jisme se ${mappedCount} project files se jude hain`);
    if (unknownCount > 0) parts.push(`aur ${unknownCount} unknown/outside project hain`);
    parts.push(`(${groups.length} group bane).`);

    // Mention top group
    if (groups.length > 0) {
      const top = groups[0];
      if (top.origin?.mappedPath) {
        parts.push(`Likely origin: ${top.origin.mappedPath} (${top.origin.status}).`);
      }
      if (top.sharedRoot) {
        parts.push(`Shared root dependency: ${top.sharedRoot.path}.`);
      }
      if (top.relatedFindings.length > 0) {
        const topFinding = top.relatedFindings[0];
        parts.push(`Related finding: ${topFinding.ruleId} (${topFinding.severity}) on ${topFinding.path}.`);
      }
    }

    parts.push('Ye static padhai hai, code chalaya nahi gaya.');
    return parts.join(' ');
  }

  // English default
  const parts: string[] = [];
  parts.push(`Error analysis: ${blocks.length} error(s) found, ${mappedCount} mapped to project files`);
  if (unknownCount > 0) parts.push(`and ${unknownCount} unknown/external`);
  parts.push(`(${groups.length} root-cause group(s)).`);

  if (groups.length > 0) {
    const top = groups[0];
    if (top.origin?.mappedPath) {
      parts.push(`Likely origin: ${top.origin.mappedPath} (${top.origin.status}).`);
    }
    if (top.sharedRoot) {
      parts.push(`Shared root dependency: ${top.sharedRoot.path}.`);
    }
    if (top.relatedFindings.length > 0) {
      const topFinding = top.relatedFindings[0];
      parts.push(`Related finding: ${topFinding.ruleId} (${topFinding.severity}) on ${topFinding.path}.`);
    }
  }

  parts.push('This is static analysis, code was not run.');
  return parts.join(' ');
}
