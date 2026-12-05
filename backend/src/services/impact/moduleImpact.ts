import type { GraphEdgeLike, GraphNodeLike } from '../../analysis/impact/computeImpact.js';

export interface ModuleEvidencePair {
  dependentPath: string;
  dependencyPath: string;
  relation: string;
  line?: number | null;
}

export interface ProjectModuleItem {
  id: string;
  label: string;
  fileCount: number;
  otherNodeCount?: number;
  directDependentsCount: number;
  directDependenciesCount: number;
}

export interface ModuleGraphNode {
  id: string;
  label: string;
  fileCount: number;
  otherNodeCount?: number;
}

export interface ModuleAdjacencyTarget {
  targetModuleId: string;
  count: number;
  evidence: ModuleEvidencePair[];
  status: 'resolved' | 'possible';
}

export interface ModuleGraph {
  modules: Map<string, ModuleGraphNode>;
  // reverseAdjacency: dependencyModuleId -> list of dependent modules that depend on it
  // (if M changes, who depends on M?)
  reverseAdjacency: Map<string, ModuleAdjacencyTarget[]>;
  // forwardAdjacency: dependentModuleId -> list of modules it depends on
  forwardAdjacency: Map<string, ModuleAdjacencyTarget[]>;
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

export interface ExplainImpactOptions {
  kind: 'file' | 'module';
  result: any;
  lang?: 'en' | 'hi';
}

/**
 * Builds the module-level graph from file-level nodes and edges.
 * Traversal direction:
 * For `serves` and `configures`: Target depends on Source (source changes -> target affected).
 * For `imports`, `tests`, `calls`, `reads`, `writes` (and defaults): Source depends on Target (target changes -> source affected).
 *
 * Cross-module edges only (X != Y).
 * Unresolved edges are ignored.
 * Self-edges are ignored.
 */
export function buildModuleGraph(
  nodes: readonly GraphNodeLike[],
  edges: readonly GraphEdgeLike[]
): ModuleGraph {
  const moduleMap = new Map<string, ModuleGraphNode>();
  const nodeToModule = new Map<string, string>();
  const moduleFileCountMap = new Map<string, number>();
  const moduleOtherNodeCountMap = new Map<string, number>();
  const nodeMap = new Map<string, GraphNodeLike>();

  // 1. Collect module nodes
  for (const node of nodes) {
    nodeMap.set(node.id, node);
    if (node.type === 'module') {
      moduleMap.set(node.id, {
        id: node.id,
        label: node.label,
        fileCount: 0,
        otherNodeCount: 0,
      });
      moduleFileCountMap.set(node.id, 0);
      moduleOtherNodeCountMap.set(node.id, 0);
    }
  }

  // 2. Map child nodes to their parent module
  for (const node of nodes) {
    if (node.type === 'module' || node.type === 'project') continue;
    if (node.parent_id && moduleMap.has(node.parent_id)) {
      nodeToModule.set(node.id, node.parent_id);

      // Count files per module:
      // A file node is frontend/backend/database/test/config with a file path, excluding api endpoints and pure env vars
      const isApi = node.type === 'api' || node.type === 'endpoint';
      const isEnvVar = node.type === 'env' || node.label.startsWith('env:') || (node.type === 'config' && !node.path?.includes('.'));
      if (!isApi && !isEnvVar) {
        const currentCount = moduleFileCountMap.get(node.parent_id) || 0;
        moduleFileCountMap.set(node.parent_id, currentCount + 1);
      } else {
        const currentOther = moduleOtherNodeCountMap.get(node.parent_id) || 0;
        moduleOtherNodeCountMap.set(node.parent_id, currentOther + 1);
      }
    }
  }

  // Update fileCount on module objects
  for (const [modId, count] of moduleFileCountMap.entries()) {
    const mod = moduleMap.get(modId);
    if (mod) {
      mod.fileCount = count;
      mod.otherNodeCount = moduleOtherNodeCountMap.get(modId) || 0;
    }
  }

  // 3. Aggregate cross-module edges
  // Key: `${dependentModuleId}->${dependencyModuleId}:${status}`
  const edgeAggregates = new Map<
    string,
    {
      dependentModuleId: string;
      dependencyModuleId: string;
      status: 'resolved' | 'possible';
      count: number;
      evidence: ModuleEvidencePair[];
      evidenceKeys: Set<string>;
    }
  >();

  for (const edge of edges) {
    // Unresolved edges are ignored
    if (edge.status === 'unresolved') continue;

    // Determine dependent file and dependency file
    let dependentNodeId: string;
    let dependencyNodeId: string;

    if (edge.relation === 'serves' || edge.relation === 'configures') {
      dependentNodeId = edge.target_id;
      dependencyNodeId = edge.source_id;
    } else {
      dependentNodeId = edge.source_id;
      dependencyNodeId = edge.target_id;
    }

    const dependentModuleId = nodeToModule.get(dependentNodeId);
    const dependencyModuleId = nodeToModule.get(dependencyNodeId);

    // Cross-module only (X != Y) and both modules must exist
    if (
      !dependentModuleId ||
      !dependencyModuleId ||
      dependentModuleId === dependencyModuleId ||
      !moduleMap.has(dependentModuleId) ||
      !moduleMap.has(dependencyModuleId)
    ) {
      continue;
    }

    const status: 'resolved' | 'possible' = edge.status === 'possible' ? 'possible' : 'resolved';
    const aggKey = `${dependentModuleId}->${dependencyModuleId}:${status}`;

    let agg = edgeAggregates.get(aggKey);
    if (!agg) {
      agg = {
        dependentModuleId,
        dependencyModuleId,
        status,
        count: 0,
        evidence: [],
        evidenceKeys: new Set<string>(),
      };
      edgeAggregates.set(aggKey, agg);
    }

    agg.count++;

    // Add up to 5 unique evidence pairs
    if (agg.evidence.length < 5) {
      const depNode = nodeMap.get(dependentNodeId);
      const targetNode = nodeMap.get(dependencyNodeId);
      const depPath = depNode?.path || depNode?.label || dependentNodeId;
      const targetPath = targetNode?.path || targetNode?.label || dependencyNodeId;

      let line: number | null = null;
      if (edge.evidence_json) {
        try {
          const parsed = JSON.parse(edge.evidence_json);
          line = parsed.line_start ?? parsed.line ?? null;
        } catch {
          // ignore invalid json
        }
      }

      const pairKey = `${depPath}->${targetPath}:${edge.relation}:${line}`;
      if (!agg.evidenceKeys.has(pairKey)) {
        agg.evidenceKeys.add(pairKey);
        agg.evidence.push({
          dependentPath: depPath,
          dependencyPath: targetPath,
          relation: edge.relation,
          line,
        });
      }
    }
  }

  // 4. Build adjacency maps
  const reverseAdjacency = new Map<string, ModuleAdjacencyTarget[]>();
  const forwardAdjacency = new Map<string, ModuleAdjacencyTarget[]>();

  for (const modId of moduleMap.keys()) {
    reverseAdjacency.set(modId, []);
    forwardAdjacency.set(modId, []);
  }

  for (const agg of edgeAggregates.values()) {
    // Reverse: dependency -> dependent (for blast radius BFS)
    const revList = reverseAdjacency.get(agg.dependencyModuleId) || [];
    revList.push({
      targetModuleId: agg.dependentModuleId,
      count: agg.count,
      evidence: agg.evidence,
      status: agg.status,
    });
    reverseAdjacency.set(agg.dependencyModuleId, revList);

    // Forward: dependent -> dependency
    const fwdList = forwardAdjacency.get(agg.dependentModuleId) || [];
    fwdList.push({
      targetModuleId: agg.dependencyModuleId,
      count: agg.count,
      evidence: agg.evidence,
      status: agg.status,
    });
    forwardAdjacency.set(agg.dependentModuleId, fwdList);
  }

  return {
    modules: moduleMap,
    reverseAdjacency,
    forwardAdjacency,
  };
}

/**
 * Computes iterative BFS rounds of module impact.
 * BFS layers from startModuleId over reverse dependencies (who depends on startModuleId).
 * - round 1 = modules that depend directly on startModuleId
 * - round 2 = modules that depend on round 1 modules, etc.
 * - every module appears once at its earliest round
 * - startModuleId itself is not listed
 * - cycles terminate correctly
 * - possible edges form a separate list
 */
export function computeModuleImpact(
  graph: ModuleGraph,
  startModuleId: string,
  options?: { depth?: number }
): ModuleImpactResult {
  const startModule = graph.modules.get(startModuleId);
  if (!startModule) {
    throw new Error(`Module ${startModuleId} not found in graph`);
  }

  const depthLimit = Math.max(1, Math.min(20, options?.depth ?? 10));

  // BFS for resolved dependencies
  const visitedDistance = new Map<string, number>();
  const moduleEvidenceMap = new Map<string, ModuleEvidencePair[]>();

  // Start node is at distance 0, not included in rounds
  visitedDistance.set(startModuleId, 0);

  // Queue holds { moduleId, distance }
  const queue: Array<{ moduleId: string; distance: number }> = [
    { moduleId: startModuleId, distance: 0 },
  ];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current.distance >= depthLimit) continue;

    const neighbors = graph.reverseAdjacency.get(current.moduleId) || [];
    for (const neighbor of neighbors) {
      // Only resolved edges form the proven rounds
      if (neighbor.status !== 'resolved') continue;

      const neighborId = neighbor.targetModuleId;

      if (!visitedDistance.has(neighborId)) {
        visitedDistance.set(neighborId, current.distance + 1);
        moduleEvidenceMap.set(neighborId, neighbor.evidence);
        queue.push({
          moduleId: neighborId,
          distance: current.distance + 1,
        });
      }
    }
  }

  // Group into rounds
  const roundsMap = new Map<number, ModuleImpactRoundModule[]>();
  for (const [modId, distance] of visitedDistance.entries()) {
    if (modId === startModuleId || distance === 0) continue;

    const mod = graph.modules.get(modId);
    if (!mod) continue;

    const roundList = roundsMap.get(distance) || [];
    roundList.push({
      id: mod.id,
      label: mod.label,
      fileCount: mod.fileCount,
      evidence: moduleEvidenceMap.get(modId) || [],
    });
    roundsMap.set(distance, roundList);
  }

  // Sort each round deterministically by label asc, then id asc
  const rounds: ModuleImpactRound[] = [];
  const sortedRoundNumbers = Array.from(roundsMap.keys()).sort((a, b) => a - b);

  for (const rNum of sortedRoundNumbers) {
    const list = roundsMap.get(rNum)!;
    list.sort((a, b) => {
      const labelCmp = a.label.localeCompare(b.label);
      if (labelCmp !== 0) return labelCmp;
      return a.id.localeCompare(b.id);
    });
    rounds.push({
      round: rNum,
      modules: list,
    });
  }

  // Identify "possibly affected" modules:
  // Modules reachable via possible edges from startModule or any proven affected module,
  // that are NOT already in the proven rounds and NOT the start module.
  const provenModuleIds = new Set(visitedDistance.keys());
  const possibleModulesMap = new Map<string, ModuleImpactRoundModule>();

  for (const sourceId of provenModuleIds) {
    const neighbors = graph.reverseAdjacency.get(sourceId) || [];
    for (const neighbor of neighbors) {
      if (neighbor.status === 'possible') {
        const neighborId = neighbor.targetModuleId;
        if (!provenModuleIds.has(neighborId) && !possibleModulesMap.has(neighborId)) {
          const mod = graph.modules.get(neighborId);
          if (mod) {
            possibleModulesMap.set(neighborId, {
              id: mod.id,
              label: mod.label,
              fileCount: mod.fileCount,
              evidence: neighbor.evidence,
            });
          }
        }
      }
    }
  }

  const possible: ModuleImpactRoundModule[] = Array.from(possibleModulesMap.values()).sort(
    (a, b) => {
      const labelCmp = a.label.localeCompare(b.label);
      if (labelCmp !== 0) return labelCmp;
      return a.id.localeCompare(b.id);
    }
  );

  // Totals: total affected modules and total affected files in rounds
  let totalModules = 0;
  let totalFiles = 0;
  for (const r of rounds) {
    totalModules += r.modules.length;
    for (const m of r.modules) {
      totalFiles += m.fileCount;
    }
  }

  return {
    module: {
      id: startModule.id,
      label: startModule.label,
      fileCount: startModule.fileCount,
    },
    rounds,
    possible,
    totals: {
      modules: totalModules,
      files: totalFiles,
    },
    direction: `Modules that depend on ${startModule.label} (downstream blast radius)`,
  };
}

/**
 * Pure deterministic English and Hinglish impact explanations (no AI).
 * Rules:
 * - Every name and number must come from the result.
 * - Short sentences, plain Hinglish in Roman script.
 * - No forbidden words: "verified", "algorithm", "guarantee", "executed", "measured".
 * - Pluralisation handled.
 * - At most first 5 names per round, then "aur <n> aur" / ", and <n> more".
 * - Honest limitation line: "Ye static padhai hai, code chalaya nahi gaya" / "This is static analysis, code was not executed".
 */
export function explainImpact(options: ExplainImpactOptions): string {
  const { kind, result, lang = 'en' } = options;
  const isHi = lang === 'hi';

  if (kind === 'module') {
    const startName = result.module?.label || 'Module';
    const rounds: ModuleImpactRound[] = result.rounds || [];
    const possibleCount = (result.possible || []).length;
    const totalModules = result.totals?.modules ?? 0;

    if (totalModules === 0 && possibleCount === 0) {
      return isHi
        ? `${startName} badalne par koi aur module affect nahi hoga. Ye static padhai hai, code chalaya nahi gaya.`
        : `Changing ${startName} will not affect other modules. This is static analysis, code was not run.`;
    }

    const roundParts: string[] = [];
    for (const r of rounds) {
      const labels = (r.modules || []).map((m: any) => m.label);
      const shown = labels.slice(0, 5);
      const remaining = labels.length - shown.length;

      let listStr = '';
      if (remaining > 0) {
        listStr = isHi
          ? `${shown.join(', ')} aur ${remaining} aur`
          : `${shown.join(', ')}, and ${remaining} more`;
      } else {
        listStr = shown.join(', ');
      }

      roundParts.push(isHi ? `round ${r.round} mein ${listStr}` : `round ${r.round}: ${listStr}`);
    }

    const roundsJoined = roundParts.join(', ');

    if (isHi) {
      const cheezWord = totalModules === 1 ? 'cheez' : 'cheezein';
      const affectVerb = totalModules === 1 ? 'hogi' : 'hongi';
      const breakdown = roundsJoined ? `: ${roundsJoined}` : '';
      return `${startName} badalne par ${totalModules} ${cheezWord} affect ${affectVerb}${breakdown}. Ye sirf pakke (resolved) rishton par based hai; ${possibleCount} rishte 'possible' hain. Ye static padhai hai, code chalaya nahi gaya.`;
    } else {
      const moduleWord = totalModules === 1 ? 'module' : 'modules';
      const breakdown = roundsJoined ? `: ${roundsJoined}` : '';
      const relWord = possibleCount === 1 ? 'relationship is' : 'relationships are';
      return `Changing ${startName} will affect ${totalModules} ${moduleWord}${breakdown}. Based on resolved relationships; ${possibleCount} ${relWord} possible. This is static analysis, code was not run.`;
    }
  }

  // kind === 'file'
  const startName = result.start?.label || result.start?.path || 'File';
  const affectedList: any[] = result.affected || [];

  // Group affected by distance
  const byDistance = new Map<number, string[]>();
  let provenCount = 0;
  let possibleCount = 0;

  for (const item of affectedList) {
    if (item.certainty === 'possible') {
      possibleCount++;
    } else {
      provenCount++;
      const dist = item.distance || 1;
      const list = byDistance.get(dist) || [];
      list.push(item.label || item.path || 'item');
      byDistance.set(dist, list);
    }
  }

  if (provenCount === 0 && possibleCount === 0) {
    return isHi
      ? `${startName} badalne par koi aur file affect nahi hogi. Ye static padhai hai, code chalaya nahi gaya.`
      : `Changing ${startName} will not affect other files. This is static analysis, code was not run.`;
  }

  const sortedDistances = Array.from(byDistance.keys()).sort((a, b) => a - b);
  const roundParts: string[] = [];

  for (const dist of sortedDistances) {
    const labels = byDistance.get(dist)!;
    const shown = labels.slice(0, 5);
    const remaining = labels.length - shown.length;

    let listStr = '';
    if (remaining > 0) {
      listStr = isHi
        ? `${shown.join(', ')} aur ${remaining} aur`
        : `${shown.join(', ')}, and ${remaining} more`;
    } else {
      listStr = shown.join(', ');
    }

    roundParts.push(isHi ? `round ${dist} mein ${listStr}` : `round ${dist}: ${listStr}`);
  }

  const roundsJoined = roundParts.join(', ');

  if (isHi) {
    const cheezWord = provenCount === 1 ? 'cheez' : 'cheezein';
    const affectVerb = provenCount === 1 ? 'hogi' : 'hongi';
    const breakdown = roundsJoined ? `: ${roundsJoined}` : '';
    return `${startName} badalne par ${provenCount} ${cheezWord} affect ${affectVerb}${breakdown}. Ye sirf pakke (resolved) rishton par based hai; ${possibleCount} rishte 'possible' hain. Ye static padhai hai, code chalaya nahi gaya.`;
  } else {
    const itemWord = provenCount === 1 ? 'item' : 'items';
    const breakdown = roundsJoined ? `: ${roundsJoined}` : '';
    const relWord = possibleCount === 1 ? 'relationship is' : 'relationships are';
    return `Changing ${startName} will affect ${provenCount} ${itemWord}${breakdown}. Based on resolved relationships; ${possibleCount} ${relWord} possible. This is static analysis, code was not run.`;
  }
}
