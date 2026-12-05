import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { getDatabase } from '../../db/connection.js';
import { config } from '../../config.js';
import type {
  Confidence,
  ProjectTourResponse,
  Scan,
  TourArchitecture,
  TourArchitectureConnection,
  TourArchitectureModule,
  TourArchitectureStyle,
  TourEnvVariable,
  TourFindingsSummary,
  TourPattern,
  TourTopFinding,
} from '../../types.js';
import { ProjectFilesMissingError, TourError } from './errors.js';
import { resolveProjectFilesRoot } from './entrypointDetector.js';
import { buildTourInventory } from './inventoryBuilder.js';
import { detectTourPatterns } from './patternDetector.js';
import { buildRequestJourneys } from './journeyBuilder.js';
import { buildOfflineTourSummary } from './offlineWalkthrough.js';
import { pathsMatch } from './mountResolver.js';

export interface BuildProjectTourOptions {
  db?: Database.Database;
  projectFilesDir?: string;
}

export function determineArchitectureStyle(
  patterns: TourPattern[],
  hasHttpConnections?: boolean,
  hasEndpointsOrCalls?: boolean
): TourArchitectureStyle {
  const detectedIds = new Set(
    patterns.filter((p) => p.confidence === 'Detected').map((p) => p.id)
  );
  const likelyIds = new Set(
    patterns.filter((p) => p.confidence === 'Likely').map((p) => p.id)
  );

  const hasEndpoints = hasEndpointsOrCalls ?? (Boolean(hasHttpConnections) || detectedIds.has('rest_route_mounting'));

  if (
    hasEndpoints &&
    ((detectedIds.has('client_server_split') && detectedIds.has('rest_route_mounting')) ||
      (hasHttpConnections &&
        (detectedIds.has('client_server_split') ||
          likelyIds.has('client_server_split') ||
          detectedIds.has('component_based_ui'))))
  ) {
    const evidence: string[] = [
      'Detected client_server_split: distinct frontend and backend directories',
    ];
    if (detectedIds.has('rest_route_mounting')) {
      evidence.push('Detected rest_route_mounting: Express/REST route handlers mounted on server');
    } else if (hasHttpConnections) {
      evidence.push('Detected HTTP connections between client components and backend endpoints');
    }
    return {
      name: 'Client-server web app',
      confidence: 'Detected',
      evidence,
    };
  }

  // If client_server_split is present, but NO endpoints or HTTP calls exist -> Scaffold / starter project
  if (!hasEndpoints && (detectedIds.has('client_server_split') || likelyIds.has('client_server_split'))) {
    return {
      name: 'Scaffold / starter project',
      confidence: 'Likely',
      evidence: [
        'Detected client_server_split: frontend and backend directory structure present',
        'No active REST endpoints or client HTTP calls detected (starter/template structure)',
      ],
    };
  }

  if (detectedIds.has('client_server_split')) {
    return {
      name: 'Client-server app',
      confidence: 'Likely',
      evidence: ['Detected client_server_split: distinct frontend and backend directories'],
    };
  }

  if (detectedIds.has('rest_route_mounting')) {
    return {
      name: 'REST API backend',
      confidence: 'Likely',
      evidence: ['Detected rest_route_mounting: Express/REST route handlers mounted on server'],
    };
  }

  if (detectedIds.has('component_based_ui')) {
    return {
      name: 'Single-page application (SPA)',
      confidence: 'Likely',
      evidence: ['Detected component_based_ui: React/frontend component hierarchy'],
    };
  }

  return {
    name: 'Unknown',
    confidence: 'Unknown',
    evidence: ['Insufficient pattern evidence to classify architectural style'],
  };
}

function getStrongestRelation(relations: string[]): string {
  const priority = ['calls', 'imports', 'reads', 'writes', 'serves', 'configures', 'tests'];
  for (const rel of priority) {
    if (relations.includes(rel)) return rel;
  }
  return relations[0] || 'imports';
}

export interface BuildTourResult {
  tour: ProjectTourResponse;
  durationMs: number;
}

/**
 * Builds the complete Project Tour for a given project.
 * Deterministic and read-only ("read, not run").
 */
export function buildProjectTour(
  projectId: string,
  options?: BuildProjectTourOptions
): ProjectTourResponse {
  const { tour } = buildProjectTourWithTiming(projectId, options);
  return tour;
}

/**
 * Builds the complete Project Tour and returns duration in ms.
 */
export function buildProjectTourWithTiming(
  projectId: string,
  options?: BuildProjectTourOptions
): BuildTourResult {
  const startTime = performance.now();
  const db = options?.db || getDatabase();

  // 1. Verify project exists
  const project = db
    .prepare('SELECT id, name FROM projects WHERE id = ?')
    .get(projectId) as { id: string; name: string } | undefined;

  if (!project) {
    throw new TourError('PROJECT_NOT_FOUND', 'Project not found', 404);
  }

  // 2. Check if project has undergone a scan (summary.counts.nodes === 0 -> 409 SCAN_REQUIRED)
  const nodeCountRow = db
    .prepare('SELECT COUNT(*) as nodeCount FROM nodes WHERE project_id = ?')
    .get(projectId) as { nodeCount: number } | undefined;

  if (!nodeCountRow || nodeCountRow.nodeCount === 0) {
    throw new TourError('SCAN_REQUIRED', 'Scan the project first [SCAN_REQUIRED]', 409);
  }

  // 3. Check storage folder existence
  const projectFilesDir =
    options?.projectFilesDir || path.resolve(config.storagePath, projectId, 'files');

  if (!fs.existsSync(projectFilesDir)) {
    throw new ProjectFilesMissingError(
      'Project files are missing. Upload the ZIP again [PROJECT_FILES_MISSING]'
    );
  }

  // 4. Latest completed scan
  const scan = db
    .prepare("SELECT * FROM scans WHERE project_id = ? AND status = 'completed' ORDER BY started_at DESC LIMIT 1")
    .get(projectId) as Scan | undefined;

  const scanId =
    scan?.id ||
    (
      db
        .prepare('SELECT scan_id FROM nodes WHERE project_id = ? LIMIT 1')
        .get(projectId) as { scan_id?: string } | undefined
    )?.scan_id ||
    'unknown';

  // 5. Build Inventory, Patterns, and Request Journeys
  const inventory = buildTourInventory(db, projectId, { projectFilesDir });
  const patterns = detectTourPatterns(db, projectId);
  const journeysResult = buildRequestJourneys(db, projectId, { projectFilesDir });

  // 6. Build Architecture
  const moduleNodes = db
    .prepare("SELECT * FROM nodes WHERE project_id = ? AND type = 'module' ORDER BY label ASC")
    .all(projectId) as Array<{ id: string; label: string; path: string; meta_json?: string | null }>;

  const moduleLabelMap = new Map(moduleNodes.map((m) => [m.id, m.label]));

  const modules: TourArchitectureModule[] = moduleNodes.map((m) => {
    const children = db
      .prepare('SELECT id, type, label, path FROM nodes WHERE project_id = ? AND parent_id = ?')
      .all(projectId, m.id) as Array<{ id: string; type: string; label: string; path: string }>;

    const fileNodes = children.filter((c) => c.type !== 'api' && !c.label.startsWith('env:'));
    const fileCount = fileNodes.length;

    let role = 'Feature module';
    if (m.label === 'shared') {
      role = 'Shared configuration & utilities';
    } else if (
      children.some((c) => c.type === 'frontend') &&
      children.some((c) => c.type === 'backend')
    ) {
      role = 'Full-stack feature module';
    } else if (children.some((c) => c.type === 'backend')) {
      role = 'Backend service module';
    } else if (children.some((c) => c.type === 'frontend')) {
      role = 'Frontend UI module';
    }

    return {
      id: m.label,
      label: m.label,
      fileCount,
      role,
      confidence: 'Detected' as Confidence,
    };
  });

  const childRows = db
    .prepare('SELECT id, parent_id FROM nodes WHERE project_id = ? AND level = 3 AND parent_id IS NOT NULL')
    .all(projectId) as Array<{ id: string; parent_id: string }>;

  const nodeModuleMap = new Map<string, string>();
  for (const row of childRows) {
    nodeModuleMap.set(row.id, row.parent_id);
  }

  const moduleIds = new Set(moduleNodes.map((m) => m.id));
  const allEdges = db
    .prepare("SELECT source_id, target_id, relation, status FROM edges WHERE project_id = ? AND status = 'resolved'")
    .all(projectId) as Array<{ source_id: string; target_id: string; relation: string; status: string }>;

  const modulePairEdges = new Map<
    string,
    { from: string; to: string; relations: string[]; count: number }
  >();

  for (const edge of allEdges) {
    const sourceModule = nodeModuleMap.get(edge.source_id);
    const targetModule = nodeModuleMap.get(edge.target_id);

    if (
      sourceModule &&
      targetModule &&
      sourceModule !== targetModule &&
      moduleIds.has(sourceModule) &&
      moduleIds.has(targetModule)
    ) {
      const sourceLabel = moduleLabelMap.get(sourceModule) || sourceModule;
      const targetLabel = moduleLabelMap.get(targetModule) || targetModule;
      const key = `${sourceLabel}->${targetLabel}`;
      const existing = modulePairEdges.get(key) || {
        from: sourceLabel,
        to: targetLabel,
        relations: [],
        count: 0,
      };
      existing.relations.push(edge.relation);
      existing.count++;
      modulePairEdges.set(key, existing);
    }
  }

  const importConnections: TourArchitectureConnection[] = Array.from(modulePairEdges.values())
    .map((pair) => ({
      from: pair.from,
      to: pair.to,
      relation: getStrongestRelation(pair.relations),
      count: pair.count,
      kind: 'import' as const,
    }));

  // Build HTTP connections from journeys and resolved client calls
  const httpPairCalls = new Map<string, { from: string; to: string; count: number }>();

  const allFileNodes = db
    .prepare("SELECT id, parent_id, path, label, type FROM nodes WHERE project_id = ? AND level = 3")
    .all(projectId) as Array<{ id: string; parent_id: string | null; path: string; label: string; type: string }>;

  function findModuleLabelForPath(filePath: string): string | undefined {
    const matchedNode = allFileNodes.find((n) => pathsMatch(n.path, filePath));
    if (matchedNode) {
      const modId = nodeModuleMap.get(matchedNode.id) || matchedNode.parent_id;
      if (modId) return moduleLabelMap.get(modId) || modId;
    }
    const parts = filePath.replace(/\\/g, '/').split('/');
    if (parts.length > 0) {
      const top = parts[0].toLowerCase();
      for (const [id, label] of moduleLabelMap.entries()) {
        if (label.toLowerCase() === top || id.toLowerCase() === top) {
          return label;
        }
      }
    }
    return undefined;
  }

  for (const j of journeysResult.journeys) {
    const clientStep = j.steps.find((s) => s.type === 'client_component');
    const handlerStep = j.steps.find(
      (s) => s.type === 'route_handler' || s.type === 'server_mount'
    );
    if (clientStep && handlerStep) {
      const fromMod = findModuleLabelForPath(clientStep.path);
      const toMod = findModuleLabelForPath(handlerStep.path);
      if (fromMod && toMod && fromMod !== toMod) {
        const key = `${fromMod}->${toMod}`;
        const existing = httpPairCalls.get(key) || { from: fromMod, to: toMod, count: 0 };
        existing.count++;
        httpPairCalls.set(key, existing);
      }
    }
  }

  if (Array.isArray(journeysResult.resolvedClientCalls)) {
    for (const call of journeysResult.resolvedClientCalls) {
      if (call.matchedEndpoint) {
        const matchingJourney = journeysResult.journeys.find(
          (j) =>
            j.endpoint === call.matchedEndpoint ||
            j.fullPath === call.matchedEndpoint ||
            j.endpoint.endsWith(call.matchedEndpoint!) ||
            (j.fullPath && j.fullPath.endsWith(call.matchedEndpoint!))
        );
        const handlerPath = matchingJourney?.steps.find(
          (s) => s.type === 'route_handler' || s.type === 'server_mount'
        )?.path;
        if (handlerPath) {
          const fromMod = findModuleLabelForPath(call.callerFile);
          const toMod = findModuleLabelForPath(handlerPath);
          if (fromMod && toMod && fromMod !== toMod) {
            const key = `${fromMod}->${toMod}`;
            const existing = httpPairCalls.get(key) || { from: fromMod, to: toMod, count: 0 };
            existing.count++;
            httpPairCalls.set(key, existing);
          }
        }
      }
    }
  }

  const httpConnections: TourArchitectureConnection[] = Array.from(httpPairCalls.values()).map(
    (h) => ({
      from: h.from,
      to: h.to,
      relation: 'calls over HTTP',
      count: h.count,
      kind: 'http' as const,
    })
  );

  const connections: TourArchitectureConnection[] = [
    ...importConnections,
    ...httpConnections,
  ].sort((a, b) => (b.count !== a.count ? b.count - a.count : a.from.localeCompare(b.from)));

  const hasHttpConnections = httpConnections.length > 0;
  const hasEndpointsOrCalls =
    journeysResult.journeys.length > 0 ||
    (journeysResult.resolvedClientCalls && journeysResult.resolvedClientCalls.length > 0) ||
    Boolean(journeysResult.skippedRoutes && journeysResult.skippedRoutes.length > 0);

  const pythonCount = inventory.languages.find((l) => l.name === 'Python')?.fileCount || 0;
  const jsTsCount = inventory.languages
    .filter((l) => ['JavaScript', 'JavaScript (JSX)', 'TypeScript', 'TypeScript (TSX)'].includes(l.name))
    .reduce((acc, l) => acc + l.fileCount, 0);
  const isPythonDominant = pythonCount > jsTsCount && pythonCount > 0;

  // Check if routes were extracted for Python
  const pythonApiNodeRow = db
    .prepare("SELECT COUNT(*) as count FROM nodes WHERE project_id = ? AND type = 'api' AND language = 'Python'")
    .get(projectId) as { count: number } | undefined;
  const pythonApiNodesCount = pythonApiNodeRow?.count || 0;

  if (isPythonDominant && pythonApiNodesCount === 0) {
    journeysResult.journeys = [];
    journeysResult.brokenCalls = [];
  }

  const style = isPythonDominant
    ? {
        name: pythonApiNodesCount > 0
          ? 'Python project (imports and web routes analysed)'
          : 'Python project (imports analysed only)',
        confidence: 'Detected' as const,
        evidence: [
          'Python files outnumber JavaScript/TypeScript files in codebase',
          pythonApiNodesCount > 0
            ? 'Web routes and import dependency graph analysed'
            : 'Import dependency graph analysed',
        ],
      }
    : determineArchitectureStyle(patterns, hasHttpConnections, hasEndpointsOrCalls);

  const architecture: TourArchitecture = {
    style,
    modules,
    connections,
  };

  // 7. Findings summary
  const findingsRows = db
    .prepare('SELECT severity, COUNT(*) as c FROM findings WHERE project_id = ? GROUP BY severity')
    .all(projectId) as Array<{ severity: string; c: number }>;

  const bySeverity = { high: 0, medium: 0, low: 0, critical: 0 };
  let totalFindings = 0;
  for (const row of findingsRows) {
    const sev = row.severity?.toLowerCase();
    if (sev === 'high') bySeverity.high = row.c;
    else if (sev === 'medium') bySeverity.medium = row.c;
    else if (sev === 'low') bySeverity.low = row.c;
    else if (sev === 'critical') bySeverity.critical = row.c;
    totalFindings += row.c;
  }

  const findingsSummary: TourFindingsSummary = {
    total: totalFindings,
    bySeverity,
  };

  // 8. Env facts
  const effectiveProjectDir = resolveProjectFilesRoot(projectFilesDir) || projectFilesDir;

  // Look for template files (.env.example, .env.sample, .env.template, .env.defaults, .env.dist)
  const templateNames = ['.env.example', '.env.sample', '.env.template', '.env.defaults', '.env.dist'];
  let templatePath: string | null = null;
  let templateContent = '';

  for (const tn of templateNames) {
    const candidate = path.resolve(effectiveProjectDir, tn);
    if (fs.existsSync(candidate)) {
      templatePath = candidate;
      try {
        templateContent = fs.readFileSync(candidate, 'utf-8');
      } catch {}
      break;
    }
  }

  if (!templatePath) {
    try {
      const subdirs = fs.readdirSync(effectiveProjectDir, { withFileTypes: true });
      for (const d of subdirs) {
        if (d.isDirectory() && d.name !== 'node_modules' && d.name !== '.git') {
          for (const tn of templateNames) {
            const candidate = path.resolve(effectiveProjectDir, d.name, tn);
            if (fs.existsSync(candidate)) {
              templatePath = candidate;
              try {
                templateContent = fs.readFileSync(candidate, 'utf-8');
              } catch {}
              break;
            }
          }
          if (templatePath) break;
        }
      }
    } catch {}
  }

  const hasTemplateFile = templatePath !== null;

  // Query graph env nodes from SQLite
  const envNodes = db
    .prepare(
      "SELECT id, label, path FROM nodes WHERE project_id = ? AND (type = 'config' OR type = 'env') AND label LIKE 'env:%'"
    )
    .all(projectId) as Array<{ id: string; label: string; path: string }>;

  const varMap = new Map<string, Set<string>>();

  for (const en of envNodes) {
    const name = en.path || en.label.replace(/^env:/, '');
    if (!name || !/^[A-Za-z0-9_]+$/.test(name)) continue;
    if (!varMap.has(name)) {
      varMap.set(name, new Set());
    }
    const readers = db
      .prepare(
        "SELECT s.path FROM edges e JOIN nodes s ON e.source_id = s.id WHERE e.project_id = ? AND e.target_id = ? AND e.relation = 'reads'"
      )
      .all(projectId, en.id) as Array<{ path: string }>;

    for (const r of readers) {
      if (
        !r.path.endsWith('.env.example') &&
        !r.path.endsWith('.env') &&
        !r.path.endsWith('.env.sample')
      ) {
        varMap.get(name)!.add(r.path);
      }
    }
  }

  // Code scan for env variable usage
  function walkCode(dir: string) {
    try {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (
          entry.name === 'node_modules' ||
          entry.name === '.git' ||
          entry.name === 'dist' ||
          entry.name === 'build'
        ) {
          continue;
        }
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walkCode(full);
        } else if (/\.(js|ts|jsx|tsx|mjs|cjs)$/i.test(entry.name)) {
          try {
            const content = fs.readFileSync(full, 'utf8');
            const rel = path.relative(effectiveProjectDir, full).replace(/\\/g, '/');

            // process.env.NAME
            const dotRegex = /process\.env\.([A-Za-z0-9_]+)/g;
            let m;
            while ((m = dotRegex.exec(content)) !== null) {
              const name = m[1];
              if (!varMap.has(name)) varMap.set(name, new Set());
              varMap.get(name)!.add(rel);
            }

            // process.env['NAME'] or process.env["NAME"]
            const bracketRegex = /process\.env\[['"]([A-Za-z0-9_]+)['"]\]/g;
            while ((m = bracketRegex.exec(content)) !== null) {
              const name = m[1];
              if (!varMap.has(name)) varMap.set(name, new Set());
              varMap.get(name)!.add(rel);
            }

            // const { A, B } = process.env
            const destructureRegex = /(?:const|let|var)\s+\{([^}]+)\}\s*=\s*process\.env/g;
            while ((m = destructureRegex.exec(content)) !== null) {
              const vars = m[1]
                .split(',')
                .map((s) => s.trim().split(':')[0].trim())
                .filter(Boolean);
              for (const name of vars) {
                if (/^[A-Za-z0-9_]+$/.test(name)) {
                  if (!varMap.has(name)) varMap.set(name, new Set());
                  varMap.get(name)!.add(rel);
                }
              }
            }

            // import.meta.env.NAME
            const metaRegex = /import\.meta\.env\.([A-Za-z0-9_]+)/g;
            while ((m = metaRegex.exec(content)) !== null) {
              const name = m[1];
              if (!varMap.has(name)) varMap.set(name, new Set());
              varMap.get(name)!.add(rel);
            }
          } catch {}
        }
      }
    } catch {}
  }

  walkCode(effectiveProjectDir);

  const envVariables: TourEnvVariable[] = Array.from(varMap.entries())
    .map(([name, readersSet]) => {
      let declaredInTemplate = false;
      if (hasTemplateFile && templateContent) {
        const regex = new RegExp(`^\\s*${name}\\s*=`, 'm');
        declaredInTemplate = regex.test(templateContent);
      }

      const source: 'template' | 'code' = declaredInTemplate ? 'template' : 'code';
      const templateNote = !hasTemplateFile ? 'no template file in project' : undefined;

      return {
        name,
        readBy: Array.from(readersSet).sort(),
        declaredInTemplate,
        source,
        templateNote,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  inventory.envVariables = envVariables;

  // 9. Top findings (all critical, high, medium; max 10, sorted by severity then path)
  const highAndMediumFindingRows = db
    .prepare("SELECT id, rule_id, severity, title, evidence_json FROM findings WHERE project_id = ? AND LOWER(severity) IN ('critical', 'high', 'medium')")
    .all(projectId) as Array<{ id: string; rule_id: string; severity: string; title: string; evidence_json: string }>;

  const topFindingsList: TourTopFinding[] = highAndMediumFindingRows.map((f) => {
    let filePath = 'unknown';
    if (f.evidence_json) {
      try {
        const parsed = JSON.parse(f.evidence_json);
        if (Array.isArray(parsed) && parsed[0]?.file) {
          filePath = parsed[0].file;
        }
      } catch {}
    }

    let plainTitle = f.title.replace(/["'`]/g, '');
    if (f.rule_id === 'broken_import') {
      plainTitle = `Broken import in ${filePath}`;
    } else if (f.rule_id === 'env_undeclared') {
      const match = f.title.match(/["']([A-Z0-9_]+)["']/);
      const varName = match ? match[1] : 'variable';
      plainTitle = `Undeclared environment variable ${varName} in ${filePath}`;
    } else if (f.rule_id === 'api_unmatched_call') {
      const match = f.title.match(/(GET|POST|PUT|DELETE|PATCH)\s+([^\s"']+)/i);
      const endpoint = match ? `${match[1].toUpperCase()} ${match[2]}` : 'endpoint';
      plainTitle = `Unmatched API call ${endpoint} in ${filePath}`;
    }

    return {
      type: f.rule_id,
      severity: f.severity.toLowerCase(),
      path: filePath,
      title: plainTitle,
    };
  });

  const severityOrder: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
  topFindingsList.sort((a, b) => {
    const orderDiff = (severityOrder[a.severity] ?? 99) - (severityOrder[b.severity] ?? 99);
    if (orderDiff !== 0) return orderDiff;
    return a.path.localeCompare(b.path);
  });

  const topFindings = topFindingsList.slice(0, 10);

  // 10. Offline Walkthrough
  const walkthrough = buildOfflineTourSummary({
    projectName: project.name,
    inventory,
    architecture,
    requestJourneys: journeysResult.journeys,
    brokenCalls: journeysResult.brokenCalls,
    patterns,
    findingsSummary,
    envVariables,
    topFindings,
  });

  const durationMs = Math.round((performance.now() - startTime) * 100) / 100;

  const tour: ProjectTourResponse = {
    projectId,
    scanId,
    generatedAt: new Date().toISOString(),
    provenance: 'read_not_run',
    inventory,
    architecture,
    requestJourneys: journeysResult.journeys,
    brokenCalls: journeysResult.brokenCalls,
    skippedRoutes: journeysResult.skippedRoutes || [],
    resolvedClientCalls: journeysResult.resolvedClientCalls,
    patterns,
    findingsSummary,
    envVariables,
    topFindings,
    walkthrough,
    journeysTruncated: journeysResult.journeysTruncated,
  };

  return { tour, durationMs };
}

