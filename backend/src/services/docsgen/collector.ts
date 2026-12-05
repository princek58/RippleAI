/**
 * backend/src/services/docsgen/collector.ts
 *
 * Collects and normalizes project analysis metadata directly from SQLite.
 * Operates with 0 storage or disk file reads.
 */

import type Database from 'better-sqlite3';
import type { ProjectDocsData, ExtractedRouteDoc, ExtractedEnvDoc } from './types.js';

export function collectProjectDocsData(db: Database.Database, projectId: string): ProjectDocsData {
  // 1. Fetch project
  const project = db
    .prepare('SELECT id, name, languages, file_count FROM projects WHERE id = ?')
    .get(projectId) as { id: string; name: string; languages: string; file_count: number } | undefined;

  if (!project) {
    const err = new Error(`Project ${projectId} not found`);
    (err as any).status = 404;
    (err as any).code = 'PROJECT_NOT_FOUND';
    throw err;
  }

  // 2. Fetch latest completed scan
  const scan = db
    .prepare('SELECT id, started_at, finished_at, files_total FROM scans WHERE project_id = ? AND status = ? ORDER BY started_at DESC LIMIT 1')
    .get(projectId, 'completed') as { id: string; started_at: string; finished_at: string | null; files_total: number } | undefined;

  if (!scan) {
    const err = new Error('No completed scan found for project. A completed scan is required to generate documentation.');
    (err as any).status = 409;
    (err as any).code = 'SCAN_REQUIRED';
    throw err;
  }

  // Calculate scan number (1-based index among completed scans)
  const scanCount = db
    .prepare('SELECT count(*) as c FROM scans WHERE project_id = ? AND status = ? AND started_at <= ?')
    .get(projectId, 'completed', scan.started_at) as { c: number };
  const scanNumber = scanCount ? scanCount.c : 1;

  const rawDate = scan.finished_at || scan.started_at || new Date().toISOString();
  const scanDate = rawDate.split('T')[0];

  let languages: string[] = [];
  try {
    languages = JSON.parse(project.languages || '[]');
  } catch {
    languages = [];
  }

  // 3. Fetch nodes
  const nodes = db
    .prepare('SELECT id, type, level, label, path, line_start, line_end, meta_json FROM nodes WHERE project_id = ? AND scan_id = ?')
    .all(projectId, scan.id) as Array<{
    id: string;
    type: string;
    level: number;
    label: string;
    path: string;
    line_start: number | null;
    line_end: number | null;
    meta_json: string | null;
  }>;

  const nodeMapById = new Map(nodes.map((n) => [n.id, n]));

  // 4. Fetch edges
  const edges = db
    .prepare('SELECT id, source_id, target_id, relation, status, confidence, evidence_json FROM edges WHERE project_id = ? AND scan_id = ?')
    .all(projectId, scan.id) as Array<{
    id: string;
    source_id: string;
    target_id: string;
    relation: string;
    status: string;
    confidence: string;
    evidence_json: string | null;
  }>;

  // 5. Fetch findings
  const findings = db
    .prepare('SELECT rule_id, count(*) as count FROM findings WHERE project_id = ? AND scan_id = ? GROUP BY rule_id ORDER BY count DESC, rule_id ASC')
    .all(projectId, scan.id) as Array<{ rule_id: string; count: number }>;

  const findingCountsByRule = findings.map((f) => ({
    rule: f.rule_id,
    count: f.count,
  }));

  // Build module architecture breakdown from file nodes (level 3)
  const fileNodes = nodes.filter((n) => ['backend', 'frontend', 'database', 'config', 'test'].includes(n.type));
  const filesByType = new Map<string, number>();
  for (const fn of fileNodes) {
    filesByType.set(fn.type, (filesByType.get(fn.type) || 0) + 1);
  }

  const moduleDescriptions: Record<string, string> = {
    backend: 'Server handlers and business logic',
    frontend: 'UI components and pages',
    database: 'Database models and schemas',
    config: 'Configuration and environment setup',
    test: 'Unit and integration tests',
  };

  const modules: Array<{ name: string; fileCount: number; description: string }> = [];
  for (const [type, count] of filesByType.entries()) {
    modules.push({
      name: type,
      fileCount: count,
      description: moduleDescriptions[type] || 'Application module components',
    });
  }

  // Sort modules predictably
  const moduleOrder = ['backend', 'frontend', 'config', 'database', 'test'];
  modules.sort((a, b) => moduleOrder.indexOf(a.name) - moduleOrder.indexOf(b.name));

  // Build API routes
  const apiNodes = nodes.filter((n) => n.type === 'api');
  const routes: ExtractedRouteDoc[] = [];

  // Index serves edges by target_id (api node id)
  const servesByTarget = new Map<string, typeof edges>();
  for (const e of edges) {
    if (e.relation === 'serves') {
      const list = servesByTarget.get(e.target_id) || [];
      list.push(e);
      servesByTarget.set(e.target_id, list);
    }
  }

  // Index calls edges by target_id (api node id)
  const callsByTarget = new Map<string, typeof edges>();
  for (const e of edges) {
    if (e.relation === 'calls') {
      const list = callsByTarget.get(e.target_id) || [];
      list.push(e);
      callsByTarget.set(e.target_id, list);
    }
  }

  for (const apiNode of apiNodes) {
    let method = 'GET';
    let urlPath = apiNode.path;

    if (apiNode.meta_json) {
      try {
        const meta = JSON.parse(apiNode.meta_json);
        if (meta.method) method = meta.method.toUpperCase();
        if (meta.path) urlPath = meta.path;
      } catch {}
    } else if (apiNode.label) {
      const parts = apiNode.label.split(' ');
      if (parts.length >= 2) {
        method = parts[0].toUpperCase();
        urlPath = parts.slice(1).join(' ');
      }
    }

    const servesList = servesByTarget.get(apiNode.id) || [];
    let handlerFile = apiNode.path;
    let handlerLine = apiNode.line_start || 1;

    if (servesList.length > 0) {
      const primaryServe = servesList[0];
      const sourceNode = nodeMapById.get(primaryServe.source_id);
      if (sourceNode) {
        handlerFile = sourceNode.path;
      }
      if (primaryServe.evidence_json) {
        try {
          const ev = JSON.parse(primaryServe.evidence_json);
          if (ev.file) handlerFile = ev.file;
          if (ev.line_start) handlerLine = ev.line_start;
        } catch {}
      }
    }

    const callsList = callsByTarget.get(apiNode.id) || [];
    const callerComponents: string[] = [];
    for (const ce of callsList) {
      const callerNode = nodeMapById.get(ce.source_id);
      if (callerNode) {
        let line = callerNode.line_start || 1;
        if (ce.evidence_json) {
          try {
            const ev = JSON.parse(ce.evidence_json);
            if (ev.line_start) line = ev.line_start;
          } catch {}
        }
        callerComponents.push(`${callerNode.path}:${line}`);
      }
    }

    routes.push({
      method,
      path: urlPath,
      handlerFile,
      handlerLine,
      matchedFrontendCalls: callsList.length,
      callingComponents: callerComponents,
    });
  }

  // Sort routes deterministically by file, path, method
  routes.sort((a, b) => {
    if (a.handlerFile !== b.handlerFile) return a.handlerFile.localeCompare(b.handlerFile);
    if (a.path !== b.path) return a.path.localeCompare(b.path);
    return a.method.localeCompare(b.method);
  });

  // Build Environment Variables from 'reads' edges
  const envMap = new Map<string, { locations: Array<{ file: string; line: number }>; inTemplate: boolean }>();

  for (const e of edges) {
    if (e.relation === 'reads') {
      let varName = '';
      let file = '';
      let line = 1;

      if (e.evidence_json) {
        try {
          const ev = JSON.parse(e.evidence_json);
          if (ev.envVar) varName = ev.envVar;
          if (ev.file) file = ev.file;
          if (ev.line_start) line = ev.line_start;
        } catch {}
      }

      if (!varName) {
        const targetNode = nodeMapById.get(e.target_id);
        if (targetNode) {
          if (targetNode.label.startsWith('env:')) {
            varName = targetNode.label.slice(4);
          } else {
            varName = targetNode.path;
          }
        }
      }

      const sourceNode = nodeMapById.get(e.source_id);
      if (!file && sourceNode) {
        file = sourceNode.path;
        line = sourceNode.line_start || 1;
      }

      if (varName && file) {
        const isTemplate =
          file.endsWith('.env.example') ||
          file.endsWith('.env.template') ||
          file.endsWith('.env.sample') ||
          file.includes('template');

        const existing = envMap.get(varName) || { locations: [], inTemplate: false };
        if (isTemplate) {
          existing.inTemplate = true;
        } else {
          // Add read location if not already recorded
          if (!existing.locations.some((l) => l.file === file && l.line === line)) {
            existing.locations.push({ file, line });
          }
        }
        envMap.set(varName, existing);
      }
    }
  }

  const envVars: ExtractedEnvDoc[] = [];
  for (const [name, info] of envMap.entries()) {
    // Sort locations deterministically
    info.locations.sort((a, b) => (a.file !== b.file ? a.file.localeCompare(b.file) : a.line - b.line));
    envVars.push({
      name,
      readLocations: info.locations,
      inTemplate: info.inTemplate,
    });
  }
  envVars.sort((a, b) => a.name.localeCompare(b.name));

  // Extract manifest commands from config nodes meta_json (NEVER from storage files)
  const manifestCommands: Array<{ name: string; command: string }> = [];
  const configNodes = nodes.filter((n) => n.type === 'config');

  for (const cn of configNodes) {
    if (cn.meta_json) {
      try {
        const meta = JSON.parse(cn.meta_json);
        if (meta.scripts && typeof meta.scripts === 'object') {
          for (const [scriptName, scriptCmd] of Object.entries(meta.scripts)) {
            if (typeof scriptCmd === 'string') {
              manifestCommands.push({
                name: scriptName,
                command: scriptCmd,
              });
            }
          }
        }
      } catch {}
    }
  }

  return {
    projectName: project.name,
    languages,
    scanNumber,
    scanDate,
    totalFiles: scan.files_total || project.file_count,
    modules,
    routes,
    envVars,
    manifestCommands,
    findingCountsByRule,
  };
}
