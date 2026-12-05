import type {
  ProjectTourResponse,
  TourEnvVariable,
  TourFindingsSummary,
  TourSkippedRoute,
  TourTopFinding,
} from '../../types.js';

export interface TourEvidencePacket {
  projectName: string;
  languages: Array<{ name: string; fileCount: number; percentage: number }>;
  frameworks: Array<{ name: string; confidence: string }>;
  libraries: string[];
  entrypoints: string[];
  configFiles: string[];
  envVariables: TourEnvVariable[];
  envVariablesTotalCount?: number;
  envVariablesCapped?: boolean;
  topFindings: TourTopFinding[];
  patterns: Array<{
    id: string;
    name: string;
    confidence: string;
    evidence: string[];
  }>;
  journeys: Array<{
    method: string;
    endpoint: string;
    title: string;
    confidence?: string;
    databaseAccess: {
      detected: boolean;
      modelPath?: string;
      confidence: string;
      note: string;
    };
    steps: Array<{
      stepIndex: number;
      type: string;
      label: string;
      path: string;
      relationToNext?: string;
    }>;
  }>;
  journeysTotalCount?: number;
  journeysOmittedCount?: number;
  brokenCalls: Array<{
    endpoint: string;
    method: string;
    callers: string[];
    notes: string[];
  }>;
  skippedRoutes: TourSkippedRoute[];
  architecture: {
    style: { name: string; confidence: string };
    modules: Array<{ label: string; role?: string; fileCount: number }>;
    connections: Array<{
      from: string;
      to: string;
      relation: string;
      count: number;
      kind?: 'import' | 'http';
    }>;
  };
  findingsSummary: TourFindingsSummary;
  truncated: boolean;
}

export interface BuildTourEvidenceResult {
  packet: TourEvidencePacket;
  allowedPaths: Set<string>;
  jsonString: string;
  byteSize: number;
}

const MAX_PACKET_BYTES = 12 * 1024; // 12 KB limit

/**
 * Normalizes and extracts allowable citation tokens from a path or endpoint.
 */
function registerPathToken(targetSet: Set<string>, rawPath: string): void {
  if (!rawPath || typeof rawPath !== 'string') return;

  const normalized = rawPath.replace(/\\/g, '/').trim();
  if (normalized.length === 0) return;

  targetSet.add(normalized);

  // If path is a file path with slash, also add basename and directory prefixes
  if (normalized.includes('/')) {
    const parts = normalized.split('/');
    const basename = parts[parts.length - 1];
    if (basename) {
      targetSet.add(basename);
    }
    // Register directory prefixes
    let dir = parts.slice(0, -1).join('/');
    while (dir && dir !== '.' && dir !== '') {
      targetSet.add(dir);
      const dirParts = dir.split('/');
      dirParts.pop();
      dir = dirParts.join('/');
    }
  }

  // If endpoint has method prefix (e.g. "GET /api/items")
  const methodMatch = normalized.match(/^(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\s+(.+)$/i);
  if (methodMatch) {
    const verb = methodMatch[1].toUpperCase();
    const sub = methodMatch[2].trim();
    targetSet.add(`${verb} ${sub}`);
    targetSet.add(sub);
  } else if (normalized.startsWith('/')) {
    // Add common verbs with the endpoint
    targetSet.add(`GET ${normalized}`);
    targetSet.add(`POST ${normalized}`);
    targetSet.add(`PUT ${normalized}`);
    targetSet.add(`DELETE ${normalized}`);
  }
}

/**
 * Builds a compact, evidence-grounded JSON packet for the AI model to explain the project.
 * Adheres strictly to security rules:
 * - NEVER includes source code, code snippets, or AST representations.
 * - NEVER includes environment variable values or .env contents.
 * - NEVER includes absolute disk paths or person names.
 * - Computes the strict `allowedPaths` set containing all cited files and endpoints.
 * - Capped at 12 KB with deterministic trimming.
 */
export function buildTourEvidencePacket(tourData: ProjectTourResponse): BuildTourEvidenceResult {
  const allowedPaths = new Set<string>();

  // Extract clean project name from headline or fallback
  const headline = tourData.walkthrough?.headline || '';
  const projectNameMatch = headline.match(/^([a-zA-Z0-9_\-]+)\s+Tour/i);
  const projectName = projectNameMatch ? projectNameMatch[1] : 'Software Project';

  const languages = (tourData.inventory?.languages || []).map((l) => ({
    name: l.name,
    fileCount: l.fileCount,
    percentage: l.percentage,
  }));

  const frameworks = (tourData.inventory?.frameworks || []).map((f) => ({
    name: f.name,
    confidence: f.confidence,
  }));

  const libraries = (tourData.inventory?.libraries || []).map((lib) => lib.name);

  const entrypoints: string[] = [];
  for (const ep of tourData.inventory?.entrypoints || []) {
    const cleanPath = ep.path.replace(/\\/g, '/');
    entrypoints.push(cleanPath);
    registerPathToken(allowedPaths, cleanPath);
  }

  const configFiles: string[] = [];
  for (const cf of tourData.inventory?.configFiles || []) {
    const cleanPath = cf.replace(/\\/g, '/');
    configFiles.push(cleanPath);
    registerPathToken(allowedPaths, cleanPath);
  }

  const rawEnvVars = tourData.envVariables || tourData.inventory?.envVariables || [];
  const envVariablesTotalCount = rawEnvVars.length;
  const envVariablesCapped = rawEnvVars.length > 40;
  const cappedEnvVars = rawEnvVars.slice(0, 40);

  const envVariables: TourEnvVariable[] = cappedEnvVars.map((ev) => {
    for (const reader of ev.readBy || []) {
      registerPathToken(allowedPaths, reader);
    }
    registerPathToken(allowedPaths, ev.name);
    return {
      name: ev.name,
      readBy: [...(ev.readBy || [])],
      declaredInTemplate: ev.declaredInTemplate,
      source: ev.source,
      templateNote: ev.templateNote,
    };
  });

  const topFindings: TourTopFinding[] = (tourData.topFindings || []).map((tf) => {
    registerPathToken(allowedPaths, tf.path);
    return {
      type: tf.type,
      severity: tf.severity,
      path: tf.path,
      title: tf.title,
    };
  });

  const patterns = (tourData.patterns || []).map((p) => {
    // Collect paths from evidence lines
    for (const ev of p.evidence || []) {
      const match = ev.match(/([a-zA-Z0-9_\-./]+\.[a-z0-9]+)/gi);
      if (match) {
        for (const m of match) {
          registerPathToken(allowedPaths, m);
        }
      }
    }
    return {
      id: p.id,
      name: p.name,
      confidence: p.confidence,
      evidence: [...(p.evidence || [])],
    };
  });

  const journeys = (tourData.requestJourneys || []).map((j) => {
    registerPathToken(allowedPaths, j.endpoint);
    registerPathToken(allowedPaths, `${j.method} ${j.endpoint}`);

    if (j.databaseAccess?.modelPath) {
      registerPathToken(allowedPaths, j.databaseAccess.modelPath);
    }

    const steps = (j.steps || []).map((s) => {
      registerPathToken(allowedPaths, s.path);
      if (s.label) {
        registerPathToken(allowedPaths, s.label);
        const parenMatch = s.label.match(/\(([^)]+)\)/);
        if (parenMatch) {
          registerPathToken(allowedPaths, parenMatch[1]);
        }
      }
      if (s.callers) {
        for (const c of s.callers) {
          registerPathToken(allowedPaths, c);
        }
      }
      return {
        stepIndex: s.stepIndex,
        type: s.type,
        label: s.label,
        path: s.path,
        relationToNext: s.relationToNext,
      };
    });

    return {
      method: j.method,
      endpoint: j.endpoint,
      title: j.title,
      confidence: j.confidence,
      databaseAccess: {
        detected: j.databaseAccess?.detected ?? false,
        modelPath: j.databaseAccess?.modelPath,
        confidence: j.databaseAccess?.confidence ?? 'Unknown',
        note: j.databaseAccess?.note || '',
      },
      steps,
    };
  });

  // Sort journeys: step count descending, then method, then endpoint path
  journeys.sort((a, b) => {
    if (b.steps.length !== a.steps.length) {
      return b.steps.length - a.steps.length;
    }
    if (a.method !== b.method) {
      return a.method.localeCompare(b.method);
    }
    return a.endpoint.localeCompare(b.endpoint);
  });

  const maxPacketJourneys = 50;
  let finalJourneys = journeys;
  let journeysTotalCount: number | undefined = undefined;
  let journeysOmittedCount: number | undefined = undefined;
  let journeysCapped = false;
  if (journeys.length > maxPacketJourneys) {
    journeysCapped = true;
    journeysTotalCount = journeys.length;
    journeysOmittedCount = journeys.length - maxPacketJourneys;
    finalJourneys = journeys.slice(0, maxPacketJourneys);
  }

  const brokenCalls = (tourData.brokenCalls || []).map((b) => {
    registerPathToken(allowedPaths, b.endpoint);
    registerPathToken(allowedPaths, `${b.method} ${b.endpoint}`);

    const callers: string[] = [];
    for (const s of b.steps || []) {
      if (s.type === 'client_component') {
        callers.push(s.path);
        registerPathToken(allowedPaths, s.path);
      }
    }

    // Strip finding UUIDs from notes for the evidence packet (UUIDs are meaningless to the reader/LLM)
    const cleanNotes = (b.unresolvedNotes || []).map((note) =>
      note.replace(/\s*\(finding:\s*[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\)/gi, '')
    );

    return {
      endpoint: b.endpoint,
      method: b.method,
      callers,
      notes: cleanNotes,
    };
  });

  const skippedRoutes = (tourData.skippedRoutes || []).map((sr) => {
    registerPathToken(allowedPaths, sr.path);
    registerPathToken(allowedPaths, `${sr.method} ${sr.path}`);
    if (sr.handlerFile && sr.handlerFile !== 'unknown') {
      registerPathToken(allowedPaths, sr.handlerFile);
    }
    return {
      method: sr.method,
      path: sr.path,
      handlerFile: sr.handlerFile,
      reason: sr.reason,
    };
  });

  const moduleIdToLabel = new Map<string, string>();
  for (const m of tourData.architecture?.modules || []) {
    if (m.id && m.label) {
      moduleIdToLabel.set(m.id, m.label);
    }
    if (m.label) {
      moduleIdToLabel.set(m.label, m.label);
    }
  }

  const architecture = {
    style: {
      name: tourData.architecture?.style?.name || 'Modular Web Application',
      confidence: tourData.architecture?.style?.confidence || 'Detected',
    },
    modules: (tourData.architecture?.modules || []).map((m) => {
      registerPathToken(allowedPaths, m.label);
      return {
        label: m.label,
        role: m.role,
        fileCount: m.fileCount,
      };
    }),
    connections: (tourData.architecture?.connections || []).map((c) => {
      const fromLabel = moduleIdToLabel.get(c.from) || c.from;
      const toLabel = moduleIdToLabel.get(c.to) || c.to;
      registerPathToken(allowedPaths, fromLabel);
      registerPathToken(allowedPaths, toLabel);
      return {
        from: fromLabel,
        to: toLabel,
        relation: c.relation,
        count: c.count,
        kind: c.kind,
      };
    }),
  };

  const findingsSummary: TourFindingsSummary = {
    total: tourData.findingsSummary?.total ?? 0,
    bySeverity: {
      high: tourData.findingsSummary?.bySeverity?.high ?? 0,
      medium: tourData.findingsSummary?.bySeverity?.medium ?? 0,
      low: tourData.findingsSummary?.bySeverity?.low ?? 0,
      critical: tourData.findingsSummary?.bySeverity?.critical ?? 0,
    },
  };

  const packet: TourEvidencePacket = {
    projectName,
    languages,
    frameworks,
    libraries,
    entrypoints,
    configFiles,
    envVariables,
    envVariablesTotalCount,
    envVariablesCapped,
    topFindings,
    patterns,
    journeys: finalJourneys,
    journeysTotalCount,
    journeysOmittedCount,
    brokenCalls,
    skippedRoutes,
    architecture,
    findingsSummary,
    truncated: journeysCapped,
  };

  // Check size cap and trim deterministically if needed
  let jsonString = JSON.stringify(packet);
  let byteSize = Buffer.byteLength(jsonString, 'utf8');

  if (byteSize > MAX_PACKET_BYTES) {
    packet.truncated = true;
    // 1. Truncate libraries to max 10
    if (packet.libraries.length > 10) {
      packet.libraries = packet.libraries.slice(0, 10);
    }
    // 2. Truncate pattern evidence lines to max 2 each
    for (const p of packet.patterns) {
      if (p.evidence.length > 2) {
        p.evidence = p.evidence.slice(0, 2);
      }
    }
    jsonString = JSON.stringify(packet);
    byteSize = Buffer.byteLength(jsonString, 'utf8');
  }

  return {
    packet,
    allowedPaths,
    jsonString,
    byteSize,
  };
}
