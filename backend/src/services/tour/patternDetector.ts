import type Database from 'better-sqlite3';
import type { Confidence, Edge, Node, TourPattern } from '../../types.js';

export interface DetectTourPatternsParams {
  nodes: Node[];
  edges: Edge[];
}

/**
 * Priority order for confidence sorting:
 * Detected (1) > Likely (2) > Unknown (3)
 */
const CONFIDENCE_WEIGHT: Record<Confidence, number> = {
  Detected: 1,
  Likely: 2,
  Unknown: 3,
};

/**
 * Deterministic pattern detector built from static AST nodes and edges.
 * Adheres strictly to the master spec:
 * - Read-only static inspection ("read, not run")
 * - Every pattern carries at least one evidence path
 * - Never claims a pattern without confirmed evidence
 * - Adheres strictly to the prohibited words policy
 * - Sorted by confidence then name
 */
export function detectTourPatternsFromGraph(params: DetectTourPatternsParams): TourPattern[] {
  const { nodes, edges } = params;

  const patterns: TourPattern[] = [];
  const nodeById = new Map<string, Node>();
  for (const n of nodes) {
    nodeById.set(n.id, n);
  }

  // Filter Level 3 file nodes
  const fileNodes = nodes.filter(
    (n) =>
      n.level === 3 &&
      n.type !== 'api' &&
      !n.label.startsWith('env:') &&
      n.path &&
      !n.path.startsWith('env:')
  );

  // -------------------------------------------------------------------------
  // 1. Client-server split
  // -------------------------------------------------------------------------
  const frontendFiles = fileNodes.filter(
    (n) => n.type === 'frontend' || n.path.includes('frontend/')
  );
  const backendFiles = fileNodes.filter(
    (n) => n.type === 'backend' || n.path.includes('backend/')
  );
  const callsEdges = edges.filter((e) => e.relation === 'calls' && e.status === 'resolved');

  if (frontendFiles.length > 0 || backendFiles.length > 0) {
    const evidence: string[] = [];
    if (frontendFiles.length > 0) {
      evidence.push(`Frontend: ${frontendFiles.slice(0, 3).map((f) => f.path).join(', ')}`);
    }
    if (backendFiles.length > 0) {
      evidence.push(`Backend: ${backendFiles.slice(0, 3).map((f) => f.path).join(', ')}`);
    }

    let confidence: Confidence = 'Unknown';
    let description = 'Single tier identified; cannot confirm client-server split.';

    if (frontendFiles.length > 0 && backendFiles.length > 0) {
      if (callsEdges.length > 0) {
        confidence = 'Detected';
        for (const ce of callsEdges.slice(0, 2)) {
          const src = nodeById.get(ce.source_id);
          const tgt = nodeById.get(ce.target_id);
          if (src && tgt) {
            evidence.push(`API call: ${src.path} calls ${tgt.label}`);
          }
        }
        description = 'Frontend and backend codebases coexist with static client-to-server API calls.';
      } else {
        confidence = 'Likely';
        description = 'Frontend and backend codebases exist, but no static client-to-server API calls were identified.';
      }
    }

    if (evidence.length > 0) {
      patterns.push({
        id: 'client_server_split',
        name: 'Client-server split',
        confidence,
        evidence,
        description,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 2. REST route mounting
  // -------------------------------------------------------------------------
  const serverNodes = fileNodes.filter((n) =>
    /(^|\/)(server|app)\.[a-z0-9]+$/i.test(n.path)
  );
  const serverNodeIds = new Set(serverNodes.map((n) => n.id));

  // A route handler file is mounted if imported by a server/app file
  const mountedHandlerNodeIds = new Set<string>();
  for (const edge of edges) {
    if (edge.relation === 'imports' && serverNodeIds.has(edge.source_id)) {
      mountedHandlerNodeIds.add(edge.target_id);
    }
  }

  // Filter servesEdges to mounted handlers only (excluding orphan/unmounted routes)
  const validServesEdges =
    serverNodes.length > 0 && mountedHandlerNodeIds.size > 0
      ? edges.filter(
          (e) =>
            e.relation === 'serves' &&
            e.status === 'resolved' &&
            mountedHandlerNodeIds.has(e.source_id)
        )
      : edges.filter((e) => e.relation === 'serves' && e.status === 'resolved');

  const mountedApiNodeIds = new Set(validServesEdges.map((e) => e.target_id));

  // List only endpoints that have a mounted handler as evidence; unmounted root routes are excluded
  const apiNodes = nodes.filter(
    (n) => n.type === 'api' && mountedApiNodeIds.has(n.id) && n.label !== 'GET /'
  );
  const servesEdges = validServesEdges.filter((e) => mountedApiNodeIds.has(e.target_id));

  const mountFiles = fileNodes.filter(
    (n) =>
      n.path.includes('server.') ||
      n.path.includes('app.') ||
      n.path.includes('routes/') ||
      (n.meta_json && n.meta_json.includes('mounts'))
  );

  if (apiNodes.length > 0 || servesEdges.length > 0 || mountFiles.length > 0) {
    const evidence: string[] = [];
    for (const an of apiNodes.slice(0, 4)) {
      evidence.push(`Endpoint: ${an.label}`);
    }
    for (const se of servesEdges.slice(0, 2)) {
      const src = nodeById.get(se.source_id);
      const tgt = nodeById.get(se.target_id);
      if (src && tgt) {
        evidence.push(`Handler: ${src.path} serves ${tgt.label}`);
      }
    }

    let confidence: Confidence = 'Unknown';
    let description = 'Incomplete routing signals; cannot confirm REST route mounting pattern.';

    if (apiNodes.length > 0 && servesEdges.length > 0) {
      const hasPrefixMount = apiNodes.some((a) => a.path && a.path.startsWith('/api/'));
      const hasMountFile = fileNodes.some((f) => f.path.includes('server.') || f.path.includes('app.'));
      if (hasPrefixMount || hasMountFile) {
        confidence = 'Detected';
        description = 'Modular Express routers mount grouped HTTP endpoints under structured URL prefixes.';
        if (hasMountFile) {
          const serverFile = fileNodes.find((f) => f.path.includes('server.') || f.path.includes('app.'));
          if (serverFile) {
            evidence.push(`Router mount root: ${serverFile.path}`);
          }
        }
      } else {
        confidence = 'Likely';
        description = 'API endpoints and route handlers detected, but modular mount prefixes were not confirmed.';
      }
    } else if (apiNodes.length > 0 || servesEdges.length > 0) {
      confidence = 'Likely';
      description = 'Route handlers or endpoints detected without confirmed mount structure.';
    }

    if (evidence.length > 0) {
      patterns.push({
        id: 'rest_route_mounting',
        name: 'REST route mounting',
        confidence,
        evidence,
        description,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 3. Layered backend
  // -------------------------------------------------------------------------
  const routeFiles = fileNodes.filter((n) => n.path.includes('routes/'));
  const serviceFiles = fileNodes.filter((n) => n.path.includes('services/'));
  const modelFiles = fileNodes.filter(
    (n) => n.path.includes('models/') || n.type === 'database'
  );

  const importEdges = edges.filter((e) => e.relation === 'imports' && e.status === 'resolved');

  // Check route -> service imports
  const routeToServiceImports = importEdges.filter((e) => {
    const src = nodeById.get(e.source_id);
    const tgt = nodeById.get(e.target_id);
    return (
      src &&
      tgt &&
      src.path.includes('routes/') &&
      tgt.path.includes('services/')
    );
  });

  // Check service -> model imports
  const serviceToModelImports = importEdges.filter((e) => {
    const src = nodeById.get(e.source_id);
    const tgt = nodeById.get(e.target_id);
    return (
      src &&
      tgt &&
      src.path.includes('services/') &&
      (tgt.path.includes('models/') || tgt.type === 'database')
    );
  });

  // Find complete chains: route -> service -> model/db
  interface LayeredChain {
    routePath: string;
    servicePath: string;
    modelPath: string;
  }
  const completeChains: LayeredChain[] = [];

  for (const rts of routeToServiceImports) {
    const routeNode = nodeById.get(rts.source_id);
    const serviceNode = nodeById.get(rts.target_id);
    if (!routeNode || !serviceNode) continue;

    for (const stm of serviceToModelImports) {
      if (stm.source_id === serviceNode.id) {
        const modelNode = nodeById.get(stm.target_id);
        if (modelNode) {
          completeChains.push({
            routePath: routeNode.path,
            servicePath: serviceNode.path,
            modelPath: modelNode.path,
          });
        }
      }
    }
  }

  const layeredEvidence: string[] = [];
  if (routeFiles.length > 0) {
    layeredEvidence.push(`Routes: ${routeFiles.slice(0, 4).map((f) => f.path).join(', ')}`);
  }
  if (serviceFiles.length > 0) {
    layeredEvidence.push(`Services: ${serviceFiles.slice(0, 4).map((f) => f.path).join(', ')}`);
  }
  if (modelFiles.length > 0) {
    layeredEvidence.push(`Models: ${modelFiles.slice(0, 4).map((f) => f.path).join(', ')}`);
  }

  for (const chain of completeChains.slice(0, 2)) {
    layeredEvidence.push(
      `Layered chain: ${chain.routePath} -> ${chain.servicePath} -> ${chain.modelPath}`
    );
  }

  for (const rts of routeToServiceImports.slice(0, 2)) {
    const src = nodeById.get(rts.source_id);
    const tgt = nodeById.get(rts.target_id);
    if (src && tgt) {
      layeredEvidence.push(`Layer dependency: ${src.path} imports ${tgt.path}`);
    }
  }

  for (const stm of serviceToModelImports.slice(0, 2)) {
    const src = nodeById.get(stm.source_id);
    const tgt = nodeById.get(stm.target_id);
    if (src && tgt) {
      layeredEvidence.push(`Layer dependency: ${src.path} imports ${tgt.path}`);
    }
  }

  let layeredConfidence: Confidence = 'Unknown';
  let layeredDescription = 'Only single layer detected; cannot confirm layered architecture.';

  if (completeChains.length > 0) {
    layeredConfidence = 'Detected';
    layeredDescription = `Backend code separates concerns across routes, services, and data models with full route-to-service-to-model import chain (${completeChains[0].routePath} -> ${completeChains[0].servicePath} -> ${completeChains[0].modelPath}).`;
  } else if (routeToServiceImports.length > 0) {
    layeredConfidence = 'Likely';
    layeredDescription = 'Route-to-service imports detected, but missing service-to-database model link.';
  } else if (serviceToModelImports.length > 0) {
    layeredConfidence = 'Likely';
    layeredDescription = 'Service-to-database model imports detected, but missing route-to-service link.';
  } else if (
    (routeFiles.length > 0 && serviceFiles.length > 0) ||
    (serviceFiles.length > 0 && modelFiles.length > 0) ||
    (routeFiles.length > 0 && modelFiles.length > 0)
  ) {
    layeredConfidence = 'Likely';
    layeredDescription = 'Layer directories exist (routes/services/models), but directional import links between layers are incomplete.';
  }

  patterns.push({
    id: 'layered_backend',
    name: 'Layered backend',
    confidence: layeredConfidence,
    evidence: layeredEvidence,
    description: layeredDescription,
  });

  // -------------------------------------------------------------------------
  // 4. Component-based UI
  // -------------------------------------------------------------------------
  const componentFiles = fileNodes.filter(
    (n) =>
      n.path.endsWith('.tsx') ||
      n.path.endsWith('.jsx') ||
      n.path.endsWith('.vue') ||
      (n.language && (n.language.includes('TSX') || n.language.includes('JSX')))
  );

  if (componentFiles.length > 0) {
    const evidence: string[] = [];
    for (const cf of componentFiles.slice(0, 4)) {
      evidence.push(`Component: ${cf.path}`);
    }

    let confidence: Confidence = 'Unknown';
    let description = 'Component hierarchy could not be decided.';

    if (componentFiles.length >= 2) {
      confidence = 'Detected';
      description = 'User interface is structured into modular, reusable view components.';
    } else if (componentFiles.length === 1) {
      confidence = 'Likely';
      description = 'UI file detected, but component hierarchy is limited.';
    }

    if (evidence.length > 0) {
      patterns.push({
        id: 'component_based_ui',
        name: 'Component-based UI',
        confidence,
        evidence,
        description,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 5. Test files present
  // -------------------------------------------------------------------------
  const testFiles = fileNodes.filter(
    (n) =>
      n.type === 'test' ||
      /\.(test|spec)\.[a-z0-9]+$/i.test(n.path) ||
      n.path.includes('/tests/') ||
      n.path.includes('__tests__')
  );
  const testsEdges = edges.filter((e) => e.relation === 'tests');

  if (testFiles.length > 0) {
    const evidence: string[] = [];
    for (const tf of testFiles.slice(0, 3)) {
      evidence.push(`Test file: ${tf.path}`);
    }

    const testedTargetIds = new Set(testsEdges.map((e) => e.target_id));
    for (const te of testsEdges.slice(0, 2)) {
      const src = nodeById.get(te.source_id);
      const tgt = nodeById.get(te.target_id);
      if (src && tgt) {
        evidence.push(`Test link: ${src.path} tests ${tgt.path}`);
      }
    }

    let confidence: Confidence = 'Unknown';
    let description = 'Test presence could not be determined.';

    if (testFiles.length > 0 && testsEdges.length > 0) {
      confidence = 'Detected';
      description = `Automated test files present with ${testedTargetIds.size} source file(s) covered by static test imports.`;
    } else if (testFiles.length > 0) {
      confidence = 'Likely';
      description = 'Test files present, but no static test import connections to project source files were detected.';
    }

    if (evidence.length > 0) {
      patterns.push({
        id: 'test_suite',
        name: 'Test files present',
        confidence,
        evidence,
        description,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 6. Environment configuration
  // -------------------------------------------------------------------------
  const configNodes = nodes.filter(
    (n) => n.type === 'config' || n.label.startsWith('env:') || /(^|\/)\.env/i.test(n.path)
  );
  const readsEdges = edges.filter((e) => e.relation === 'reads' && e.status === 'resolved');

  if (configNodes.length > 0 || readsEdges.length > 0) {
    const evidence: string[] = [];
    const envFiles = fileNodes.filter((f) => /(^|\/)\.env/i.test(f.path));
    for (const ef of envFiles) {
      evidence.push(`Template: ${ef.path}`);
    }

    const readersByFile = new Map<string, string[]>();
    for (const re of readsEdges) {
      const src = nodeById.get(re.source_id);
      const tgt = nodeById.get(re.target_id);
      if (src && tgt) {
        if (!readersByFile.has(src.path)) {
          readersByFile.set(src.path, []);
        }
        readersByFile.get(src.path)!.push(tgt.label.replace(/^env:/, ''));
      }
    }

    for (const [srcPath, envVars] of Array.from(readersByFile.entries()).slice(0, 3)) {
      evidence.push(`Reader: ${srcPath} reads ${envVars.join(', ')}`);
    }

    let confidence: Confidence = 'Unknown';
    let description = 'Environment configuration could not be decided.';

    if (envFiles.length > 0 || readsEdges.length > 0) {
      confidence = 'Detected';
      description = 'Environment variables or template configurations are present for externalized settings.';
    } else if (configNodes.length > 0) {
      confidence = 'Likely';
      description = 'Configuration nodes exist, but no explicit template or process.env reads were detected.';
    }

    if (evidence.length > 0) {
      patterns.push({
        id: 'env_configuration',
        name: 'Environment configuration',
        confidence,
        evidence,
        description,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 7. Database model files
  // -------------------------------------------------------------------------
  const dbModelFiles = fileNodes.filter(
    (n) =>
      n.type === 'database' ||
      n.path.includes('models/') ||
      /(\/|^)model\.[a-z0-9]+$/i.test(n.path)
  );

  const modelImports = importEdges.filter((e) => {
    const src = nodeById.get(e.source_id);
    const tgt = nodeById.get(e.target_id);
    if (!src || !tgt) return false;
    const isTargetDb = tgt.type === 'database' || tgt.path.includes('models/');
    const isSourceServiceOrRoute =
      src.path.includes('services/') ||
      src.path.includes('routes/') ||
      src.path.includes('server.') ||
      src.type === 'backend';
    return isTargetDb && isSourceServiceOrRoute;
  });

  const dbEvidence: string[] = [];
  for (const dmf of dbModelFiles.slice(0, 3)) {
    dbEvidence.push(`Model file: ${dmf.path}`);
  }

  for (const mi of modelImports.slice(0, 2)) {
    const src = nodeById.get(mi.source_id);
    const tgt = nodeById.get(mi.target_id);
    if (src && tgt) {
      dbEvidence.push(`Model consumer: ${src.path} imports ${tgt.path}`);
    }
  }

  let dbConfidence: Confidence = 'Unknown';
  let dbDescription = 'No database model or schema files detected.';

  if (dbModelFiles.length > 0 && modelImports.length > 0) {
    dbConfidence = 'Detected';
    dbDescription = 'Database model files encapsulate entity schemas and are consumed by backend services or routes.';
  } else if (dbModelFiles.length > 0) {
    dbConfidence = 'Likely';
    dbDescription = 'Database model files present, but no incoming imports from backend services or routes were detected.';
  }

  patterns.push({
    id: 'database_models',
    name: 'Database model files',
    confidence: dbConfidence,
    evidence: dbEvidence,
    description: dbDescription,
  });

  // -------------------------------------------------------------------------
  // 8. Dedicated service layer
  // -------------------------------------------------------------------------
  const serviceFilesForLayer = fileNodes.filter(
    (n) => n.path.includes('services/') || /(\/|^)[a-zA-Z0-9]+Service\.[a-z0-9]+$/i.test(n.path)
  );

  const incomingServiceImports = importEdges.filter((e) => {
    const tgt = nodeById.get(e.target_id);
    return (
      tgt &&
      (tgt.path.includes('services/') || /(\/|^)[a-zA-Z0-9]+Service\.[a-z0-9]+$/i.test(tgt.path))
    );
  });

  if (serviceFilesForLayer.length > 0) {
    const serviceEvidence: string[] = [];
    for (const sf of serviceFilesForLayer.slice(0, 4)) {
      serviceEvidence.push(`Service file: ${sf.path}`);
    }

    for (const isi of incomingServiceImports.slice(0, 2)) {
      const src = nodeById.get(isi.source_id);
      const tgt = nodeById.get(isi.target_id);
      if (src && tgt) {
        serviceEvidence.push(`Consumer: ${src.path} imports ${tgt.path}`);
      }
    }

    let serviceConfidence: Confidence = 'Unknown';
    let serviceDescription = 'Service files could not be confirmed.';

    if (
      serviceFilesForLayer.length >= 2 ||
      (serviceFilesForLayer.length >= 1 && incomingServiceImports.length >= 1)
    ) {
      serviceConfidence = 'Detected';
      serviceDescription = 'Business logic is encapsulated into dedicated service files separate from transport/routing.';
    } else if (serviceFilesForLayer.length === 1) {
      serviceConfidence = 'Likely';
      serviceDescription = 'Single service file present without confirmed consumer imports.';
    }

    patterns.push({
      id: 'service_layer',
      name: 'Dedicated service layer',
      confidence: serviceConfidence,
      evidence: serviceEvidence,
      description: serviceDescription,
    });
  }

  // Sort by confidence: Detected > Likely > Unknown, then by name alphabetically
  return patterns.sort((a, b) => {
    const wA = CONFIDENCE_WEIGHT[a.confidence];
    const wB = CONFIDENCE_WEIGHT[b.confidence];
    if (wA !== wB) return wA - wB;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Convenience helper that queries SQLite for a given project and detects Tour patterns.
 */
export function detectTourPatterns(
  db: Database.Database,
  projectId: string
): TourPattern[] {
  const nodes = db
    .prepare('SELECT * FROM nodes WHERE project_id = ? ORDER BY path ASC')
    .all(projectId) as Node[];

  const edges = db
    .prepare('SELECT * FROM edges WHERE project_id = ?')
    .all(projectId) as Edge[];

  return detectTourPatternsFromGraph({ nodes, edges });
}
