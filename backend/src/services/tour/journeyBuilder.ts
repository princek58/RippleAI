import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { config } from '../../config.js';
import { detectServerEntrypoints } from './entrypointDetector.js';
import {
  scanProjectMounts,
  resolveMountChain,
  resolveAllMountChains,
  formatMountPointLabel,
  pathsMatch,
  composePrefixes,
  composeRoutePath,
  type MountPoint,
} from './mountResolver.js';
import {
  isClientFile,
  resolveClientCalls,
  normalizeParamPath,
  type ResolvedClientCall,
} from './clientCallResolver.js';
import type {
  Confidence,
  Edge,
  Finding,
  JourneyStep,
  JourneyStepType,
  Node,
  RequestJourney,
  RequestJourneysResult,
  TourSkippedRoute,
} from '../../types.js';

export interface BuildRequestJourneysParams {
  nodes: Node[];
  edges: Edge[];
  findings?: Finding[];
  projectFilesDir?: string;
}

function resolveEdgeConfidence(edge?: Edge): Confidence {
  if (!edge || edge.status === 'unresolved') {
    return 'Unknown';
  }
  if (edge.status === 'resolved' && edge.confidence === 'confirmed') {
    return 'Detected';
  }
  return 'Likely';
}

function cleanOrigin(str: string): string {
  if (!str) return str;
  return str.replace(/\/?https?:\/\/[^\/\s"'`)]+/gi, '');
}

function cleanEndpointPath(pathStr: string): string {
  if (!pathStr) return '/';
  if (pathStr === '*') return '*';
  let s = cleanOrigin(pathStr);
  if (!s.startsWith('/')) s = '/' + s;
  return s.replace(/\/+/g, '/');
}

/**
 * Builds request journeys for all API endpoints in stored scan data.
 * Adheres strictly to the master spec:
 * - Read-only static inspection ("read, not run")
 * - Journey order: client -> endpoint -> handler -> mount -> service(s) -> model -> db -> config(s)
 * - Cycle-safe forward traversal with depth and step limits
 * - Server mount step is a branch marker with relationToNext: 'mounts'
 * - Config steps list env names only, each with the file that reads them
 * - Sorted by step count descending, safety capped at 500 journeys
 */
export function buildRequestJourneysFromGraph(
  params: BuildRequestJourneysParams
): RequestJourneysResult {
  const { nodes, edges, findings = [], projectFilesDir } = params;

  const nodeById = new Map<string, Node>();
  for (const n of nodes) {
    nodeById.set(n.id, n);
  }

  // Discover candidate server entrypoints and all router mounts across the project
  const serverCandidates = detectServerEntrypoints(projectFilesDir, nodes);
  const serverPaths = serverCandidates.map((c) => c.path);
  const scanned = projectFilesDir
    ? scanProjectMounts(projectFilesDir)
    : { allFiles: [], allMounts: [], allImports: [], allRoutes: [] };
  const allMounts = scanned.allMounts;
  const allImports = scanned.allImports;
  const allRoutes = scanned.allRoutes || [];

  const apiNodes = nodes.filter((n) => n.type === 'api');
  let journeys: RequestJourney[] = [];
  const brokenCalls: RequestJourney[] = [];
  const skipped: { endpoint: string; reason: string }[] = [];
  const skippedRoutes: TourSkippedRoute[] = [];

  const knownEndpoints = apiNodes.map((n) => {
    const rawMethod = n.label.split(' ')[0] || 'GET';
    const method = /^(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)$/i.test(rawMethod)
      ? rawMethod.toUpperCase()
      : 'GET';
    let rawEndpointPath = n.path || n.label.replace(/^[A-Z]+\s+/, '');
    const endpointPath = cleanEndpointPath(rawEndpointPath);
    return { method, path: endpointPath };
  });

  const resolvedClientCalls = projectFilesDir
    ? resolveClientCalls(projectFilesDir, knownEndpoints)
    : [];

  for (const apiNode of apiNodes) {
    const rawMethod = apiNode.label.split(' ')[0] || 'GET';
    const method = /^(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)$/i.test(rawMethod)
      ? rawMethod.toUpperCase()
      : 'GET';
    let rawEndpointPath = apiNode.path || apiNode.label.replace(/^[A-Z]+\s+/, '');
    const endpointPath = cleanEndpointPath(rawEndpointPath);

    // Incoming callers from client components
    const incomingCalls = edges.filter(
      (e) => e.target_id === apiNode.id && e.relation === 'calls'
    );
    const callerNodes: { node: Node; edge: Edge }[] = [];
    for (const callEdge of incomingCalls) {
      const callerNode = nodeById.get(callEdge.source_id);
      if (callerNode) {
        callerNodes.push({ node: callerNode, edge: callEdge });
      }
    }
    callerNodes.sort((a, b) => a.node.path.localeCompare(b.node.path));

    // Matching route handlers serving this endpoint
    const incomingServes = edges.filter(
      (e) => e.target_id === apiNode.id && e.relation === 'serves'
    );

    if (incomingServes.length === 0) {
      const reason = 'No route handler serves this endpoint';
      skipped.push({
        endpoint: `${method} ${endpointPath}`,
        reason,
      });
      skippedRoutes.push({
        method,
        path: endpointPath,
        handlerFile: 'unknown',
        reason,
      });
      continue;
    }

    const servesEdge = incomingServes[0];
    let handlerNode = nodeById.get(servesEdge.source_id);
    if (!handlerNode) {
      const reason = 'Route handler node could not be resolved from graph';
      skipped.push({
        endpoint: `${method} ${endpointPath}`,
        reason,
      });
      skippedRoutes.push({
        method,
        path: endpointPath,
        handlerFile: 'unknown',
        reason,
      });
      continue;
    }

    // If handlerNode is a client wrapper, route through matching backend handler in mounts
    // exists in allMounts matching this endpoint. If found, route through the real backend handler
    // and record the client component as a caller.
    if (isClientFile(handlerNode.path, handlerNode.type)) {
      let cleanPath = endpointPath;
      const match =
        cleanPath.match(/^https?:\/\/[^\/]+(\/.*)$/) ||
        cleanPath.match(/^\/https?:\/\/[^\/]+(\/.*)$/);
      if (match) cleanPath = match[1];

      let matchedBackendFile: string | undefined = undefined;
      for (const m of allMounts) {
        if (m.kind === 'router.route') {
          const chainResult = resolveMountChain(m.file, allMounts, serverPaths);
          const prefix = chainResult.composedPrefix;
          const fullPath =
            (prefix === '/' ? '' : prefix) +
            (m.prefix.startsWith('/') ? m.prefix : '/' + m.prefix);
          if (
            fullPath === cleanPath ||
            fullPath === cleanPath.replace(/\/$/, '') ||
            fullPath + '/' === cleanPath ||
            normalizeParamPath(fullPath) === normalizeParamPath(cleanPath)
          ) {
            matchedBackendFile = m.file;
            break;
          }
        }
      }

      if (matchedBackendFile) {
        const backendNode = nodes.find((n) => pathsMatch(n.path, matchedBackendFile!));
        if (backendNode) {
          callerNodes.push({ node: handlerNode, edge: servesEdge });
          handlerNode = backendNode;
        } else {
          continue;
        }
      } else {
        continue;
      }
    }

    // Resolve server mount chain and server import edges
    const isHandlerServerEntry = serverPaths.some((sp) => pathsMatch(sp, handlerNode.path));

    const serverImportEdges = edges.filter(
      (e) =>
        e.target_id === handlerNode.id &&
        e.relation === 'imports' &&
        (nodeById.get(e.source_id)?.path.includes('server.') ||
          nodeById.get(e.source_id)?.path.includes('app.') ||
          serverPaths.some((sp) => pathsMatch(sp, nodeById.get(e.source_id)?.path || '')) ||
          /(^|\/)(server|app)\.[a-z0-9]+$/i.test(nodeById.get(e.source_id)?.path || ''))
    );

    const mountChain = resolveMountChain(handlerNode.path, allMounts, serverPaths);

    // Rule change: a handler is "not mounted" ONLY when NO server/router file imports it.
    // Check code imports and graph imports (excluding self-references)
    const matchingCodeImports = allImports.filter(
      (imp) =>
        !pathsMatch(imp.importerFile, handlerNode.path) &&
        pathsMatch(imp.targetFile, handlerNode.path)
    );
    const matchingGraphImports = edges
      .filter(
        (e) =>
          e.source_id !== handlerNode.id &&
          e.target_id === handlerNode.id &&
          e.relation === 'imports'
      )
      .map((e) => ({
        importerFile: nodeById.get(e.source_id)?.path || '',
        line: 1,
      }))
      .filter(
        (imp) =>
          imp.importerFile &&
          !pathsMatch(imp.importerFile, handlerNode.path) &&
          !imp.importerFile.includes('.test.') &&
          !imp.importerFile.includes('.spec.')
      );

    const hasAnyMount =
      isHandlerServerEntry ||
      mountChain.mounts.length > 0 ||
      matchingCodeImports.length > 0 ||
      matchingGraphImports.length > 0 ||
      serverImportEdges.length > 0;

    const hasServerFiles =
      serverCandidates.length > 0 ||
      nodes.some(
        (n) =>
          /(^|\/)(server|app)\.[a-z0-9]+$/i.test(n.path) ||
          n.path.includes('server.') ||
          n.path.includes('app.')
      );

    if (hasServerFiles && !hasAnyMount) {
      const hasUnresolvedImports = edges.some(
        (e) =>
          (e.source_id === handlerNode.id || e.target_id === handlerNode.id) &&
          e.status === 'unresolved'
      );
      const reason = hasUnresolvedImports
        ? 'Handler file has an unresolved import and is not mounted by any server file'
        : 'Handler file is not mounted by any server file read';

      skipped.push({
        endpoint: `${method} ${endpointPath}`,
        reason,
      });
      skippedRoutes.push({
        method,
        path: endpointPath,
        handlerFile: handlerNode.path,
        reason,
      });
      continue;
    }

    const unresolvedNotes: string[] = [];
    const journeySteps: JourneyStep[] = [];

    // Check if fullPath should be computed from composedPrefix
    let fullPath: string | undefined = undefined;
    if (
      mountChain.composedPrefix &&
      mountChain.composedPrefix !== '/' &&
      mountChain.composedPrefix !== 'Unknown'
    ) {
      const normPrefix = mountChain.composedPrefix.startsWith('/')
        ? mountChain.composedPrefix
        : '/' + mountChain.composedPrefix;
      if (!endpointPath.startsWith(normPrefix)) {
        fullPath = composePrefixes([{ prefix: normPrefix }, { prefix: endpointPath }]);
      }
    }

    // 1. Client component step (if any)
    if (callerNodes.length > 0) {
      const firstCaller = callerNodes[0];
      const callerConfidence = resolveEdgeConfidence(firstCaller.edge);
      if (firstCaller.edge.status === 'unresolved') {
        unresolvedNotes.push(`Unresolved caller link from ${firstCaller.node.path}`);
      }

      journeySteps.push({
        stepIndex: 1,
        type: 'client_component',
        nodeId: firstCaller.node.id,
        label: firstCaller.node.label,
        path: firstCaller.node.path,
        relationToNext: 'calls',
        confidence: callerConfidence,
        callers:
          callerNodes.length > 1
            ? callerNodes.map((c) => c.node.path)
            : undefined,
      });
    } else if (resolvedClientCalls.length > 0) {
      const journeyNormPath = normalizeParamPath(fullPath || endpointPath);
      const match = resolvedClientCalls.find(
        (c) =>
          c.method &&
          c.method.toUpperCase() === method.toUpperCase() &&
          ((c.matchedEndpoint && normalizeParamPath(c.matchedEndpoint) === journeyNormPath) ||
            (c.urlPattern && normalizeParamPath(c.urlPattern) === journeyNormPath))
      );
      if (match) {
        const baseName = path.basename(match.callerFile);
        journeySteps.push({
          stepIndex: 1,
          type: 'client_component',
          nodeId: `client-${match.callerFile.replace(/[^a-zA-Z0-9_-]/g, '-')}`,
          label: `${baseName} (resolved by Tour from ${match.via})`,
          path: match.callerFile,
          relationToNext: 'calls',
          confidence: match.confidence,
          originStripped: match.originStripped,
        });
      }
    }

    // 2. API endpoint step
    const cleanApiEndpoint = cleanEndpointPath(fullPath || endpointPath);
    journeySteps.push({
      stepIndex: journeySteps.length + 1,
      type: 'api_endpoint',
      nodeId: apiNode.id,
      label: `${method} ${cleanApiEndpoint}`,
      path: cleanApiEndpoint,
      relationToNext: 'serves',
      confidence: 'Detected',
    });

    // 3. Route handler step
    const handlerConfidence = resolveEdgeConfidence(servesEdge);
    if (servesEdge.status === 'unresolved') {
      unresolvedNotes.push(`Unresolved handler serving ${method} ${cleanApiEndpoint}`);
    }
    journeySteps.push({
      stepIndex: journeySteps.length + 1,
      type: 'route_handler',
      nodeId: handlerNode.id,
      label: handlerNode.label,
      path: handlerNode.path,
      relationToNext: 'imports',
      confidence: handlerConfidence,
    });

    // 4. Server mount step(s): branch marker(s) with relationToNext = "mounts"
    if (mountChain.mounts.length > 0) {
      for (const m of mountChain.mounts) {
        const mountNode = nodes.find((n) => pathsMatch(n.path, m.file));
        const nodeId = mountNode ? mountNode.id : `mount-${m.file.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
        const mountConfidence: Confidence = m.isUnknown ? 'Unknown' : 'Detected';
        if (m.isUnknown) {
          unresolvedNotes.push(`Dynamic mount prefix detected in ${m.file} line ${m.line}`);
        }
        journeySteps.push({
          stepIndex: journeySteps.length + 1,
          type: 'server_mount',
          nodeId,
          label: formatMountPointLabel(m),
          path: m.file,
          relationToNext: 'mounts',
          confidence: mountConfidence,
        });
      }
    } else if (isHandlerServerEntry) {
      const baseName = path.basename(handlerNode.path);
      journeySteps.push({
        stepIndex: journeySteps.length + 1,
        type: 'server_mount',
        nodeId: handlerNode.id,
        label: `${baseName} (mounted at "/")`,
        path: handlerNode.path,
        relationToNext: 'mounts',
        confidence: 'Detected',
      });
    } else if (matchingCodeImports.length > 0 || matchingGraphImports.length > 0) {
      const imp = matchingCodeImports[0] || matchingGraphImports[0];
      const mountNode = nodes.find((n) => pathsMatch(n.path, imp.importerFile));
      const nodeId = mountNode ? mountNode.id : `mount-${imp.importerFile.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
      unresolvedNotes.push(`mount style not recognized at ${imp.importerFile}:${imp.line}`);
      journeySteps.push({
        stepIndex: journeySteps.length + 1,
        type: 'server_mount',
        nodeId,
        label: `${imp.importerFile} (mount style not recognized)`,
        path: imp.importerFile,
        relationToNext: 'mounts',
        confidence: 'Unknown',
      });
    } else if (serverImportEdges.length > 0) {
      const mountEdge = serverImportEdges[0];
      const serverNode = nodeById.get(mountEdge.source_id);
      if (serverNode) {
        const baseName = path.basename(serverNode.path);
        journeySteps.push({
          stepIndex: journeySteps.length + 1,
          type: 'server_mount',
          nodeId: serverNode.id,
          label: `${baseName} (mounted at "/")`,
          path: serverNode.path,
          relationToNext: 'mounts',
          confidence: resolveEdgeConfidence(mountEdge),
        });
      }
    }

    // 5. Follow the forward import chain from handler: handler -> service -> model -> db -> config
    const visited = new Set<string>([handlerNode.id]);
    const chainNodes: { node: Node; edge: Edge; stepType: JourneyStepType }[] = [];
    const configNodes: { node: Node; edge: Edge; readerNode: Node }[] = [];
    let modelNodeInfo: { node: Node; edge: Edge } | null = null;

    // Helper to collect config reads from a specific node
    const collectConfigReadsFrom = (sourceNode: Node) => {
      const readsEdges = edges.filter(
        (e) => e.source_id === sourceNode.id && e.relation === 'reads'
      );
      for (const re of readsEdges) {
        const targetNode = nodeById.get(re.target_id);
        if (
          targetNode &&
          (targetNode.type === 'config' || targetNode.label.startsWith('env:'))
        ) {
          if (!configNodes.some((c) => c.node.id === targetNode.id)) {
            configNodes.push({ node: targetNode, edge: re, readerNode: sourceNode });
          }
        }
      }
    };

    // Forward chain traversal (prioritizing services leading to models/db)
    const queue: [string, number][] = [[handlerNode.id, 0]];
    while (queue.length > 0 && chainNodes.length < 8) {
      const [currentId, depth] = queue.shift()!;
      if (depth >= 4) continue;
      const currentNode = nodeById.get(currentId);
      if (!currentNode) continue;

      collectConfigReadsFrom(currentNode);

      const outgoingImports = edges.filter(
        (e) => e.source_id === currentId && e.relation === 'imports'
      );

      for (const importEdge of outgoingImports) {
        if (importEdge.status === 'unresolved') {
          unresolvedNotes.push(
            `Unresolved import link from ${nodeById.get(currentId)?.path || currentId}`
          );
          continue;
        }

        const targetNode = nodeById.get(importEdge.target_id);
        if (!targetNode) continue;

        if (visited.has(targetNode.id)) {
          continue; // Cycle guard
        }
        visited.add(targetNode.id);

        collectConfigReadsFrom(targetNode);

        const isModel =
          targetNode.path.includes('models/') ||
          /(\/|^)model\.[a-z0-9]+$/i.test(targetNode.path);

        const isDbHelper =
          targetNode.type === 'database' ||
          targetNode.path.includes('config/db') ||
          /(\/|^)db\.[a-z0-9]+$/i.test(targetNode.path);

        const isService =
          targetNode.path.includes('services/') ||
          targetNode.path.includes('service') ||
          targetNode.path.includes('controllers/') ||
          targetNode.path.includes('controller');

        // Only include service, model, and db helper on the core request path
        if (isModel) {
          if (!modelNodeInfo) modelNodeInfo = { node: targetNode, edge: importEdge };
          chainNodes.push({ node: targetNode, edge: importEdge, stepType: 'model' });
          queue.push([targetNode.id, depth + 1]);
        } else if (isDbHelper) {
          chainNodes.push({ node: targetNode, edge: importEdge, stepType: 'database' });
          queue.push([targetNode.id, depth + 1]);
        } else if (isService) {
          chainNodes.push({ node: targetNode, edge: importEdge, stepType: 'service' });
          queue.push([targetNode.id, depth + 1]);
        }
      }
    }

    // Sort chain nodes in sequential dependency order: service -> model -> database
    chainNodes.sort((a, b) => {
      const order: Record<string, number> = { service: 1, model: 2, database: 3 };
      return (order[a.stepType] || 4) - (order[b.stepType] || 4);
    });

    // If no chain nodes were found, handler has no outgoing service link
    if (chainNodes.length === 0 && configNodes.length === 0) {
      const handlerStep = journeySteps.find((s) => s.type === 'route_handler');
      if (handlerStep) handlerStep.relationToNext = undefined;
    }

    // Append chain steps with real relationToNext
    for (let i = 0; i < chainNodes.length; i++) {
      const cn = chainNodes[i];
      const isLastChainNode = i === chainNodes.length - 1;
      let relToNext: string | undefined = 'imports';

      if (isLastChainNode) {
        relToNext = configNodes.length > 0 ? 'reads' : undefined;
      } else if (cn.stepType === 'database') {
        relToNext = 'reads';
      }

      journeySteps.push({
        stepIndex: journeySteps.length + 1,
        type: cn.stepType,
        nodeId: cn.node.id,
        label: cn.node.label,
        path: cn.node.path,
        relationToNext: relToNext,
        confidence: resolveEdgeConfidence(cn.edge),
      });
    }

    // 6. Calculate databaseAccess block
    let databaseAccess: RequestJourney['databaseAccess'];
    if (modelNodeInfo) {
      const modelConf = resolveEdgeConfidence(modelNodeInfo.edge);
      databaseAccess = {
        detected: true,
        modelPath: modelNodeInfo.node.path,
        confidence: modelConf,
        note: 'Model file found via static import. Queries are read, not run.',
      };
    } else {
      databaseAccess = {
        detected: false,
        confidence: 'Unknown',
        note: 'No direct model import detected on this request path.',
      };
    }

    // 7. Append Config steps (names only, each noting the file that reads them)
    for (let i = 0; i < configNodes.length; i++) {
      const cn = configNodes[i];
      const cleanName = cn.node.label.replace(/^env:/, '');
      const isLastConfig = i === configNodes.length - 1;

      journeySteps.push({
        stepIndex: journeySteps.length + 1,
        type: 'config',
        nodeId: cn.node.id,
        label: `${cleanName} (read by ${cn.readerNode.path})`,
        path: cleanName,
        relationToNext: isLastConfig ? undefined : 'reads',
        confidence: resolveEdgeConfidence(cn.edge),
      });
    }

    // Re-index steps to ensure strictly sequential stepIndex starting at 1
    for (let idx = 0; idx < journeySteps.length; idx++) {
      journeySteps[idx].stepIndex = idx + 1;
    }

    // Format safe slug id: e.g. journey-get-api-items
    const safeSlug = endpointPath
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const journeyId = `journey-${method.toLowerCase()}-${safeSlug || 'root'}`;

    const hasUnknownStep = journeySteps.some((s) => s.confidence === 'Unknown');
    const hasLikelyStep = journeySteps.some((s) => s.confidence === 'Likely');
    const journeyConfidence: Confidence = hasUnknownStep
      ? 'Unknown'
      : hasLikelyStep
      ? 'Likely'
      : 'Detected';

    let confidenceReason: string;
    if (journeyConfidence === 'Detected') {
      confidenceReason = 'All request steps statically detected from source code.';
    } else if (journeyConfidence === 'Likely') {
      confidenceReason = 'Request steps resolved with heuristic inference.';
    } else {
      confidenceReason =
        unresolvedNotes.length > 0
          ? unresolvedNotes[0]
          : 'One or more request steps could not be statically resolved.';
    }

    const cleanJourneyEndpoint = cleanEndpointPath(endpointPath);
    const cleanJourneyFullPath = fullPath ? cleanEndpointPath(fullPath) : undefined;
    journeys.push({
      id: journeyId,
      title: `${method} ${cleanJourneyFullPath || cleanJourneyEndpoint}`,
      method,
      endpoint: cleanJourneyEndpoint,
      fullPath: cleanJourneyFullPath,
      steps: journeySteps,
      databaseAccess,
      unresolvedNotes,
      confidence: journeyConfidence,
      confidenceReason,
    });
  }

  // ---------------------------------------------------------------------------
  // Broken calls: unmatched API calls and unresolved calls edges
  // ---------------------------------------------------------------------------
  // 1. From node meta.apiCalls (e.g. client component calling unmatched endpoint)
  for (const n of nodes) {
    if (n.meta_json) {
      try {
        const meta = JSON.parse(n.meta_json);
        if (Array.isArray(meta.apiCalls)) {
          for (const call of meta.apiCalls) {
            if (!call.matched && call.url) {
              const normUrl = normalizeParamPath(call.url);
              const method = (call.method || 'GET').toUpperCase();

              const matchingFinding = findings.find(
                (f) =>
                  f.rule_id === 'api_unmatched_call' &&
                  f.evidence_json &&
                  f.evidence_json.includes(n.path)
              );

              // Check if resolved by clientCallResolver or matches an existing journey
              const isResolvedByTour =
                resolvedClientCalls.some(
                  (rc) =>
                    rc.matchedEndpoint &&
                    rc.method.toUpperCase() === method &&
                    (normalizeParamPath(rc.urlPattern) === normUrl ||
                      normalizeParamPath(rc.matchedEndpoint) === normUrl) &&
                    (!matchingFinding || (pathsMatch(rc.callerFile, n.path) && rc.line === call.line))
                ) ||
                journeys.some(
                  (j) =>
                    !matchingFinding &&
                    j.method.toUpperCase() === method &&
                    (normalizeParamPath(j.endpoint) === normUrl ||
                      (j.fullPath && normalizeParamPath(j.fullPath) === normUrl))
                );

              if (isResolvedByTour) {
                continue;
              }

              const cleanCallUrl = cleanEndpointPath(call.url);
              const safeSlug = cleanCallUrl
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '');

              brokenCalls.push({
                id: `broken-call-${n.id.slice(0, 6)}-${safeSlug}`,
                title: `${method} ${cleanCallUrl}`,
                method,
                endpoint: cleanCallUrl,
                findingId: matchingFinding?.id,
                steps: [
                  {
                    stepIndex: 1,
                    type: 'client_component',
                    nodeId: n.id,
                    label: n.label,
                    path: n.path,
                    line: call.line,
                    relationToNext: 'calls',
                    confidence: 'Unknown',
                  },
                  {
                    stepIndex: 2,
                    type: 'api_endpoint',
                    label: `${method} ${call.url} (unmatched)`,
                    path: call.url,
                    confidence: 'Unknown',
                  },
                ],
                databaseAccess: {
                  detected: false,
                  confidence: 'Unknown',
                  note: 'Unmatched API call; no backend route or database handler reached.',
                },
                unresolvedNotes: [
                  `Unmatched API call: ${method} ${call.url} called by ${n.path}${
                    call.line ? ` (line ${call.line})` : ''
                  } has no matching backend route handler`,
                ],
                confidence: 'Unknown',
                confidenceReason: 'Unmatched API call has no matching backend route handler.',
              });
            }
          }
        }
      } catch {
        // Ignore JSON parse errors on node meta
      }
    }
  }

  // 2. From unresolved calls edges (e.g. Dynamic.tsx runtime URL)
  const unresolvedCallEdges = edges.filter(
    (e) => e.relation === 'calls' && e.status === 'unresolved'
  );
  for (const uce of unresolvedCallEdges) {
    const srcNode = nodeById.get(uce.source_id);
    if (!srcNode) continue;

    // Avoid duplicating if already handled by meta.apiCalls
    if (brokenCalls.some((bc) => bc.steps.some((s) => s.path === srcNode.path))) {
      continue;
    }

    brokenCalls.push({
      id: `broken-runtime-${uce.id.slice(0, 8)}`,
      title: 'Unresolved call (dynamic URL)',
      method: 'Unknown',
      endpoint: 'Dynamic runtime URL',
      steps: [
        {
          stepIndex: 1,
          type: 'client_component',
          nodeId: srcNode.id,
          label: srcNode.label,
          path: srcNode.path,
          relationToNext: 'calls',
          confidence: 'Unknown',
        },
        {
          stepIndex: 2,
          type: 'api_endpoint',
          label: 'Dynamic runtime URL (unresolved)',
          path: 'dynamic_runtime_url',
          confidence: 'Unknown',
        },
      ],
      databaseAccess: {
        detected: false,
        confidence: 'Unknown',
        note: 'Dynamic runtime-built URL cannot be resolved statically.',
      },
      unresolvedNotes: [
        `Dynamic or runtime-built URL in ${srcNode.path} cannot be resolved to a static API endpoint`,
      ],
      confidence: 'Unknown',
      confidenceReason: 'Dynamic or runtime-built URL cannot be resolved to a static API endpoint.',
    });
  }

  // Enforce route coverage from statically discovered route definitions:
  // (1) Unmounted routes -> added to skippedRoutes per route definition
  // (2) Mounted routes without client callers -> synthesized journeys
  for (const r of allRoutes) {
    if (isClientFile(r.file)) continue;

    const allChains = resolveAllMountChains(r.file, allMounts, serverPaths);
    if (allChains.length === 0) {
      // Unmounted route
      const alreadySkipped = skippedRoutes.some(
        (sr) =>
          pathsMatch(sr.handlerFile, r.file) &&
          sr.method === r.method &&
          (sr.path === r.subpath || sr.path === composeRoutePath('', r.subpath))
      );
      if (!alreadySkipped) {
        skippedRoutes.push({
          method: r.method,
          path: r.subpath,
          handlerFile: r.file,
          reason: 'Handler file is not mounted by any server file read',
        });
      }
    } else {
      // Mounted route! Iterate over each resolved mount chain (e.g. /t and /ud)
      for (const chainResult of allChains) {
        const rawFullEndpointPath = composeRoutePath(chainResult.composedPrefix, r.subpath);
        const fullEndpointPath = cleanEndpointPath(rawFullEndpointPath);
        const alreadyHasJourney = journeys.some(
          (j) =>
            j.method.toUpperCase() === r.method.toUpperCase() &&
            (j.endpoint === fullEndpointPath ||
              j.fullPath === fullEndpointPath ||
              normalizeParamPath(j.fullPath || j.endpoint) === normalizeParamPath(fullEndpointPath) ||
              j.title === `${r.method} ${fullEndpointPath}`)
        );
        if (!alreadyHasJourney) {
          const journeySteps: JourneyStep[] = [];
          journeySteps.push({
            stepIndex: 1,
            type: 'api_endpoint',
            label: `${r.method} ${fullEndpointPath}`,
            path: fullEndpointPath,
            relationToNext: 'serves',
            confidence: 'Detected',
          });

          const handlerNode = nodes.find((n) => pathsMatch(n.path, r.file));
          const handlerNodeId = handlerNode
            ? handlerNode.id
            : `handler-${r.file.replace(/[^a-zA-Z0-9_-]/g, '-')}`;

          journeySteps.push({
            stepIndex: 2,
            type: 'route_handler',
            nodeId: handlerNodeId,
            label: path.basename(r.file),
            path: r.file,
            relationToNext: chainResult.mounts.length > 0 ? 'mounts' : undefined,
            confidence: 'Detected',
          });

          for (const m of chainResult.mounts) {
            const mountNode = nodes.find((n) => pathsMatch(n.path, m.file));
            const nodeId = mountNode
              ? mountNode.id
              : `mount-${m.file.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
            journeySteps.push({
              stepIndex: journeySteps.length + 1,
              type: 'server_mount',
              nodeId,
              label: formatMountPointLabel(m),
              path: m.file,
              relationToNext: 'mounts',
              confidence: m.isUnknown ? 'Unknown' : 'Detected',
            });
          }

          let hasDb = false;
          let modelPath: string | undefined;
          if (handlerNode) {
            const outImports = edges.filter(
              (e) => e.source_id === handlerNode.id && e.relation === 'imports'
            );
            for (const ie of outImports) {
              const targetNode = nodeById.get(ie.target_id);
              if (!targetNode) continue;
              if (targetNode.path.includes('models/') || targetNode.path.includes('model')) {
                hasDb = true;
                if (!modelPath) modelPath = targetNode.path;
                journeySteps.push({
                  stepIndex: journeySteps.length + 1,
                  type: 'model',
                  nodeId: targetNode.id,
                  label: targetNode.label,
                  path: targetNode.path,
                  relationToNext: 'imports',
                  confidence: 'Detected',
                });
              } else if (
                targetNode.path.includes('services/') ||
                targetNode.path.includes('service') ||
                targetNode.path.includes('controllers/') ||
                targetNode.path.includes('controller')
              ) {
                journeySteps.push({
                  stepIndex: journeySteps.length + 1,
                  type: 'service',
                  nodeId: targetNode.id,
                  label: targetNode.label,
                  path: targetNode.path,
                  relationToNext: 'imports',
                  confidence: 'Detected',
                });
              }
            }
          }

          journeys.push({
            id: `journey-${r.method.toLowerCase()}-${fullEndpointPath.replace(/[^a-zA-Z0-9_-]/g, '-')}`,
            method: r.method,
            endpoint: fullEndpointPath,
            title: `${r.method} ${fullEndpointPath}`,
            steps: journeySteps,
            foundBy: 'source',
            databaseAccess: {
              detected: hasDb,
              modelPath,
              confidence: hasDb ? 'Detected' : 'Unknown',
              note: hasDb
                ? 'Model file found via static import. Queries are read, not run.'
                : 'No direct database access detected.',
            },
            unresolvedNotes: [],
            confidence: 'Detected',
            confidenceReason: 'All request steps statically detected from source code.',
          });
        } else {
          // Record duplicate mount for existing journey
          const existing = journeys.find(
            (j) =>
              j.method.toUpperCase() === r.method.toUpperCase() &&
              (j.endpoint === fullEndpointPath ||
                j.fullPath === fullEndpointPath ||
                normalizeParamPath(j.fullPath || j.endpoint) === normalizeParamPath(fullEndpointPath) ||
                j.title === `${r.method} ${fullEndpointPath}`)
          );
          if (existing) {
            if (!existing.duplicateMounts) existing.duplicateMounts = [];
            for (const m of chainResult.mounts) {
              const desc = `${m.file}:${m.line}`;
              if (!existing.duplicateMounts.includes(desc)) {
                existing.duplicateMounts.push(desc);
              }
              const note = `Duplicate route mount at ${desc}`;
              if (!existing.unresolvedNotes.includes(note)) {
                existing.unresolvedNotes.push(note);
              }
            }
          }
        }
      }
    }
  }

  // Deduplicate journeys with identical method + normalized full path
  const mergedJourneys: RequestJourney[] = [];
  const journeyByMethodPath = new Map<string, RequestJourney>();
  for (const j of journeys) {
    const pathKey = `${j.method.toUpperCase()} ${normalizeParamPath(j.fullPath || j.endpoint)}`;
    const existing = journeyByMethodPath.get(pathKey);
    if (!existing) {
      journeyByMethodPath.set(pathKey, j);
      mergedJourneys.push(j);
    } else {
      // Merge duplicate:
      // 1. If existing has no client component but j does, add client component
      const existingHasClient = existing.steps.some((s) => s.type === 'client_component');
      const jClientStep = j.steps.find((s) => s.type === 'client_component');
      if (!existingHasClient && jClientStep) {
        existing.steps.unshift({ ...jClientStep, stepIndex: 1 });
        existing.steps.forEach((s, idx) => {
          s.stepIndex = idx + 1;
        });
      }
      // 2. Collect extra mount lines
      if (!existing.duplicateMounts) existing.duplicateMounts = [];
      for (const s of j.steps) {
        if (s.type === 'server_mount') {
          const desc = s.path;
          if (!existing.duplicateMounts.includes(desc)) {
            existing.duplicateMounts.push(desc);
          }
          const note = `Duplicate route mount at ${desc}`;
          if (!existing.unresolvedNotes.includes(note)) {
            existing.unresolvedNotes.push(note);
          }
        }
      }
    }
  }
  journeys = mergedJourneys;

  // Sort journeys by step count descending, then method, then endpoint path
  journeys.sort((a, b) => {
    if (b.steps.length !== a.steps.length) {
      return b.steps.length - a.steps.length;
    }
    if (a.method !== b.method) {
      return a.method.localeCompare(b.method);
    }
    return a.endpoint.localeCompare(b.endpoint);
  });

  const MAX_JOURNEYS = 500;
  let journeysTruncated: { total: number; shown: number } | undefined = undefined;
  const totalCount = journeys.length;
  if (journeys.length > MAX_JOURNEYS) {
    journeysTruncated = { total: totalCount, shown: MAX_JOURNEYS };
    journeys = journeys.slice(0, MAX_JOURNEYS);
  }

  return {
    journeys,
    brokenCalls,
    totalJourneys: totalCount,
    skipped,
    skippedRoutes,
    resolvedClientCalls,
    journeysTruncated,
  };
}

/**
 * Convenience helper that queries SQLite for a given project and builds its RequestJourneys.
 */
export function buildRequestJourneys(
  db: Database.Database,
  projectId: string,
  options?: { projectFilesDir?: string }
): RequestJourneysResult {
  const projectFilesDir =
    options?.projectFilesDir || path.resolve(config.storagePath, projectId, 'files');

  const nodes = db
    .prepare('SELECT * FROM nodes WHERE project_id = ? ORDER BY path ASC')
    .all(projectId) as Node[];

  const edges = db
    .prepare('SELECT * FROM edges WHERE project_id = ?')
    .all(projectId) as Edge[];

  const findings = db
    .prepare('SELECT * FROM findings WHERE project_id = ?')
    .all(projectId) as Finding[];

  return buildRequestJourneysFromGraph({
    nodes,
    edges,
    findings,
    projectFilesDir: fs.existsSync(projectFilesDir) ? projectFilesDir : undefined,
  });
}
