import crypto from 'node:crypto';
import path from 'node:path';
import config from '../../config.js';
import type { ScannedFile } from '../scanner/types.js';
import { parseFile } from '../parser/parser.js';
import { resolveImport } from '../parser/resolver.js';
import type { ParsedFileResult } from '../parser/types.js';
import type { GraphNode, GraphEdge, BuildGraphResult } from './types.js';
import { extractPythonImports } from '../python/extractImports.js';
import {
  resolvePythonImport,
  detectPythonRoots,
  parseDeclaredDependencies,
  type PythonResolveContext,
} from '../python/resolveImports.js';
import { extractPythonEnvReads } from '../python/extractEnv.js';
import { extractProjectRoutes } from '../python/extractRoutes.js';

export interface BuildGraphOptions {
  projectId: string;
  scanId: string;
  projectName?: string;
}

/**
 * Builds the static analysis dependency graph for a project.
 * Design guarantees:
 * - Evidence-first, deterministic
 * - No fake or hallucinated nodes
 * - Level 1 project & modules, Level 3 files, APIs, and config nodes
 * - Clean edges: imports, calls, serves, reads, tests
 */
export function buildGraph(
  files: ScannedFile[],
  options: BuildGraphOptions
): BuildGraphResult {
  const { projectId, scanId, projectName = 'project' } = options;

  const effectiveFiles = config.pythonAnalysis
    ? files
    : files.filter((f) => f.language !== 'Python' && !f.path.endsWith('.py'));

  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const syntaxErrors: string[] = [];

  // Map of project files for quick lookup
  const filesSet = new Set(effectiveFiles.map((f) => f.path));
  const fileNodesByPath = new Map<string, GraphNode>();

  // 1. Project Node (Level 1)
  const projectNodeId = crypto.randomUUID();
  const projectNode: GraphNode = {
    id: projectNodeId,
    project_id: projectId,
    scan_id: scanId,
    type: 'project',
    level: 1,
    parent_id: null,
    label: projectName,
    path: '/',
  };
  nodes.push(projectNode);

  // 2. Module Nodes (Level 1)
  const pythonModuleByFilePath = new Map<string, string>();
  const jsModules = new Set<string>();

  for (const f of effectiveFiles) {
    const isPy = f.language === 'Python' || f.path.endsWith('.py');
    if (!isPy) {
      jsModules.add(f.module);
    }
  }

  const pyRoots = detectPythonRoots(filesSet);

  for (const f of effectiveFiles) {
    const isPy = f.language === 'Python' || f.path.endsWith('.py');
    if (!isPy) continue;

    // Find root matching this file (longest prefix match)
    let matchedRoot = '';
    for (const r of pyRoots) {
      if (r === '') {
        if (!matchedRoot) matchedRoot = '';
      } else if (f.path.startsWith(r + '/')) {
        if (r.length > matchedRoot.length) {
          matchedRoot = r;
        }
      }
    }

    const rel = matchedRoot ? f.path.slice(matchedRoot.length + 1) : f.path;
    const parts = rel.split('/');

    let modName = 'scripts';
    if (parts.length > 1) {
      const topPkg = parts[0];
      const initPath = matchedRoot ? `${matchedRoot}/${topPkg}/__init__.py` : `${topPkg}/__init__.py`;
      if (filesSet.has(initPath) || (topPkg !== 'tests' && topPkg !== 'test' && topPkg !== 'scripts')) {
        modName = topPkg;
      }
    }

    if (jsModules.has(modName)) {
      modName = `${modName} (py)`;
    }

    pythonModuleByFilePath.set(f.path, modName);
  }

  // Extract all unique modules from scanned files
  const allModuleNames = new Set<string>();
  for (const f of effectiveFiles) {
    const isPy = f.language === 'Python' || f.path.endsWith('.py');
    if (isPy) {
      allModuleNames.add(pythonModuleByFilePath.get(f.path) || 'scripts');
    } else {
      allModuleNames.add(f.module);
    }
  }
  allModuleNames.add('shared');

  const moduleNames = Array.from(allModuleNames).sort();

  const moduleNodesByName = new Map<string, GraphNode>();
  for (const modName of moduleNames) {
    const modNodeId = crypto.randomUUID();
    const modNode: GraphNode = {
      id: modNodeId,
      project_id: projectId,
      scan_id: scanId,
      type: 'module',
      level: 1,
      parent_id: projectNodeId,
      label: modName,
      path: `module:${modName}`,
    };
    nodes.push(modNode);
    moduleNodesByName.set(modName, modNode);
  }

  // 3. Parse all files and create Level 3 File Nodes
  const parsedFilesByPath = new Map<string, ParsedFileResult>();

  for (const file of effectiveFiles) {
    const isPy = file.language === 'Python' || file.path.endsWith('.py');
    const parsed = isPy ? null : parseFile(file);
    if (parsed) {
      parsedFilesByPath.set(file.path, parsed);

      if (parsed.syntaxError) {
        syntaxErrors.push(`${file.path}: ${parsed.syntaxError}`);
      }
    }

    const assignedModule = isPy
      ? (pythonModuleByFilePath.get(file.path) || 'scripts')
      : file.module;

    const parentModule =
      moduleNodesByName.get(assignedModule) ??
      moduleNodesByName.get('shared') ??
      projectNode;

    const fileNodeId = crypto.randomUUID();
    const fileNode: GraphNode = {
      id: fileNodeId,
      project_id: projectId,
      scan_id: scanId,
      type: file.type,
      level: 3,
      parent_id: parentModule.id,
      label: path.posix.basename(file.path),
      path: file.path,
      language: file.language,
      meta_json: JSON.stringify({
        size: file.size,
        functions: parsed?.functions || [],
        packages: parsed?.packages || [],
      }),
    };

    nodes.push(fileNode);
    fileNodesByPath.set(file.path, fileNode);
  }

  // 4. Resolve Route Mounts across backend files
  // e.g. server.js has app.use('/api/notices', noticesRouter)
  // Map identifier -> prefix, then find where that identifier was imported from
  const routePrefixByFilePath = new Map<string, string>();

  for (const file of files) {
    const parsed = parsedFilesByPath.get(file.path);
    if (!parsed || parsed.mounts.length === 0) continue;

    for (const mount of parsed.mounts) {
      if (!mount.routerIdentifier) continue;

      // Find import in this file matching the router identifier
      // e.g. const noticesRouter = require('./routes/notices')
      for (const imp of parsed.imports) {
        if (!imp.specifier) continue;
        const resolved = resolveImport(file.path, imp.specifier, filesSet);
        if (resolved.isResolved && resolved.targetPath) {
          // Check if router identifier name matches the import stem
          const stem = path.posix.basename(imp.specifier).replace(/\.[a-z0-9]+$/i, '');
          const identLower = mount.routerIdentifier.toLowerCase();
          if (identLower.includes(stem.toLowerCase())) {
            routePrefixByFilePath.set(resolved.targetPath, mount.prefix);
          }
        }
      }
    }
  }

  // 5. Create Level 3 API Nodes and 'serves' edges from route files
  const apiNodes: GraphNode[] = [];

  for (const file of files) {
    if (file.type === 'frontend') continue;
    const parsed = parsedFilesByPath.get(file.path);
    if (!parsed || parsed.routes.length === 0) continue;

    const fileNode = fileNodesByPath.get(file.path)!;
    const mountPrefix = routePrefixByFilePath.get(file.path) || '';

    for (const route of parsed.routes) {
      // Normalize full path: mountPrefix + route.path
      let fullPath = mountPrefix;
      if (route.path === '/' || route.path === '') {
        fullPath = mountPrefix || '/';
      } else {
        const cleanedSub = route.path.startsWith('/') ? route.path : `/${route.path}`;
        fullPath = mountPrefix ? `${mountPrefix}${cleanedSub}` : cleanedSub;
      }

      // Avoid creating duplicate API nodes for the same method + fullPath in the same file
      const label = `${route.method} ${fullPath}`;
      const existing = apiNodes.find(
        (n) => n.label === label && n.path === fullPath
      );

      let apiNodeId = existing?.id;
      if (!existing) {
        apiNodeId = crypto.randomUUID();
        const apiNode: GraphNode = {
          id: apiNodeId,
          project_id: projectId,
          scan_id: scanId,
          type: 'api',
          level: 3,
          parent_id: fileNode.parent_id,
          label,
          path: fullPath,
          line_start: route.line,
          line_end: route.line,
          language: file.language,
          meta_json: JSON.stringify({
            method: route.method,
            path: fullPath,
            returnLiteral: route.returnLiteral,
            handlerFile: file.path,
            handlerLine: route.line,
          }),
        };
        nodes.push(apiNode);
        apiNodes.push(apiNode);
      }

      // 'serves' edge from route file to api node
      edges.push({
        id: crypto.randomUUID(),
        project_id: projectId,
        scan_id: scanId,
        source_id: fileNode.id,
        target_id: apiNodeId!,
        relation: 'serves',
        status: 'resolved',
        confidence: 'confirmed',
        evidence_json: JSON.stringify({
          file: file.path,
          line_start: route.line,
          line_end: route.line,
        }),
      });
    }
  }

  // 5b. Create Level 3 API Nodes and 'serves' edges for Python web routes
  if (config.pythonAnalysis) {
    const pythonFilesForRoutes: Array<{ path: string; content?: string }> = [];
    for (const file of effectiveFiles) {
      if (file.language === 'Python' || file.path.endsWith('.py')) {
        pythonFilesForRoutes.push({ path: file.path, content: file.content || '' });
      }
    }

    if (pythonFilesForRoutes.length > 0) {
      const pyRoutesResult = extractProjectRoutes(pythonFilesForRoutes);

      for (const route of pyRoutesResult.routes) {
        const fileNode = fileNodesByPath.get(route.file);
        if (!fileNode) continue;

        const fullPath = route.path;
        const label = `${route.method} ${fullPath}`;
        const existing = apiNodes.find(
          (n) => n.label === label && n.path === fullPath
        );

        let apiNodeId = existing?.id;
        if (!existing) {
          apiNodeId = crypto.randomUUID();
          const apiNode: GraphNode = {
            id: apiNodeId,
            project_id: projectId,
            scan_id: scanId,
            type: 'api',
            level: 3,
            parent_id: fileNode.parent_id,
            label,
            path: fullPath,
            line_start: route.line,
            line_end: route.line,
            language: 'Python',
            meta_json: JSON.stringify({
              method: route.method,
              path: fullPath,
              framework: route.framework,
              prefixResolved: route.prefixResolved,
            }),
          };
          nodes.push(apiNode);
          apiNodes.push(apiNode);
        }

        // 'serves' edge from route file to api node
        edges.push({
          id: crypto.randomUUID(),
          project_id: projectId,
          scan_id: scanId,
          source_id: fileNode.id,
          target_id: apiNodeId!,
          relation: 'serves',
          status: 'resolved',
          confidence: 'confirmed',
          evidence_json: JSON.stringify({
            file: route.file,
            line_start: route.line,
            line_end: route.line,
            framework: route.framework,
          }),
        });
      }
    }
  }

  // 6. Create Level 3 Config Nodes for environment variables and 'reads' edges
  const configNodesByName = new Map<string, GraphNode>();
  const sharedModuleId =
    moduleNodesByName.get('shared')?.id ?? projectNodeId;

  for (const file of effectiveFiles) {
    const parsed = parsedFilesByPath.get(file.path);
    if (!parsed || parsed.envVars.length === 0) continue;

    const fileNode = fileNodesByPath.get(file.path)!;
    // Track unique env vars per file to avoid redundant duplicate edges
    const seenEnvPerFile = new Set<string>();

    for (const ev of parsed.envVars) {
      if (seenEnvPerFile.has(ev.name)) continue;
      seenEnvPerFile.add(ev.name);

      let configNode = configNodesByName.get(ev.name);
      if (!configNode) {
        configNode = {
          id: crypto.randomUUID(),
          project_id: projectId,
          scan_id: scanId,
          type: 'config',
          level: 3,
          parent_id: sharedModuleId,
          label: `env:${ev.name}`,
          path: ev.name,
          language: 'Environment',
          meta_json: JSON.stringify({ envName: ev.name }),
        };
        nodes.push(configNode);
        configNodesByName.set(ev.name, configNode);
      }

      // 'reads' edge from file to config node
      edges.push({
        id: crypto.randomUUID(),
        project_id: projectId,
        scan_id: scanId,
        source_id: fileNode.id,
        target_id: configNode.id,
        relation: 'reads',
        status: 'resolved',
        confidence: 'confirmed',
        evidence_json: JSON.stringify({
          file: file.path,
          line_start: ev.line,
          line_end: ev.line,
          envVar: ev.name,
        }),
      });
    }
  }

  // 6b. Create Level 3 Config Nodes for Python environment variables and 'reads' edges
  for (const file of effectiveFiles) {
    const isPy = file.language === 'Python' || file.path.endsWith('.py');
    if (!isPy) continue;

    const pyEnvReads = extractPythonEnvReads(file.content || '');
    if (pyEnvReads.length === 0) continue;

    const fileNode = fileNodesByPath.get(file.path)!;
    const seenEnvPerFile = new Set<string>();

    for (const ev of pyEnvReads) {
      if (ev.isDynamic || !ev.name || seenEnvPerFile.has(ev.name)) continue;
      seenEnvPerFile.add(ev.name);

      let configNode = configNodesByName.get(ev.name);
      if (!configNode) {
        configNode = {
          id: crypto.randomUUID(),
          project_id: projectId,
          scan_id: scanId,
          type: 'config',
          level: 3,
          parent_id: sharedModuleId,
          label: `env:${ev.name}`,
          path: ev.name,
          language: 'Environment',
          meta_json: JSON.stringify({ envName: ev.name }),
        };
        nodes.push(configNode);
        configNodesByName.set(ev.name, configNode);
      }

      edges.push({
        id: crypto.randomUUID(),
        project_id: projectId,
        scan_id: scanId,
        source_id: fileNode.id,
        target_id: configNode.id,
        relation: 'reads',
        status: 'resolved',
        confidence: 'confirmed',
        evidence_json: JSON.stringify({
          file: file.path,
          line_start: ev.line,
          line_end: ev.line,
          envVar: ev.name,
        }),
      });
    }
  }

  // 7. Create Import & Test Edges
  for (const file of effectiveFiles) {
    const parsed = parsedFilesByPath.get(file.path);
    if (!parsed || parsed.imports.length === 0) continue;

    const fileNode = fileNodesByPath.get(file.path)!;

    for (const imp of parsed.imports) {
      if (imp.isExternal) {
        // Bare package import: recorded in file node metadata, no node created
        continue;
      }

      if (imp.isUnresolved || !imp.specifier) {
        // Dynamic import with variable argument: unresolved edge
        edges.push({
          id: crypto.randomUUID(),
          project_id: projectId,
          scan_id: scanId,
          source_id: fileNode.id,
          target_id: fileNode.id,
          relation: 'imports',
          status: 'unresolved',
          confidence: 'hypothesis',
          evidence_json: JSON.stringify({
            file: file.path,
            line_start: imp.line,
            line_end: imp.line,
            type: 'dynamic_import_unresolved',
          }),
        });
        continue;
      }

      // Resolve relative import against project files
      const resolved = resolveImport(file.path, imp.specifier, filesSet);

      if (resolved.isResolved && resolved.targetPath) {
        const targetNode = fileNodesByPath.get(resolved.targetPath);
        if (targetNode) {
          const relation = file.type === 'test' ? 'tests' : 'imports';
          edges.push({
            id: crypto.randomUUID(),
            project_id: projectId,
            scan_id: scanId,
            source_id: fileNode.id,
            target_id: targetNode.id,
            relation,
            status: 'resolved',
            confidence: 'confirmed',
            evidence_json: JSON.stringify({
              file: file.path,
              line_start: imp.line,
              line_end: imp.line,
              specifier: imp.specifier,
            }),
          });
        }
      } else {
        // Broken import or escapes project root: unresolved edge
        edges.push({
          id: crypto.randomUUID(),
          project_id: projectId,
          scan_id: scanId,
          source_id: fileNode.id,
          target_id: fileNode.id,
          relation: 'imports',
          status: 'unresolved',
          confidence: 'confirmed',
          evidence_json: JSON.stringify({
            file: file.path,
            line_start: imp.line,
            line_end: imp.line,
            specifier: imp.specifier,
            reason: resolved.reason || 'FILE_NOT_FOUND',
          }),
        });
      }
    }
  }

  // 7b. Create Python Import & Test Edges
  const filesContentMap = new Map<string, string>();
  for (const f of effectiveFiles) {
    if (f.content) filesContentMap.set(f.path, f.content);
  }
  const declaredDeps = parseDeclaredDependencies(filesContentMap);
  const pyCtx: PythonResolveContext = {
    files: filesSet,
    declaredDeps,
    roots: pyRoots,
  };

  for (const file of effectiveFiles) {
    const isPy = file.language === 'Python' || file.path.endsWith('.py');
    if (!isPy) continue;

    const fileNode = fileNodesByPath.get(file.path);
    if (!fileNode) continue;

    const extractRes = extractPythonImports(file.content || '', file.path);

    for (const imp of extractRes.imports) {
      const res = resolvePythonImport(imp, file.path, pyCtx);

      // Stdlib and external imports create NO edges and NO nodes
      if (
        res.status === 'stdlib' ||
        res.status === 'external_declared' ||
        res.status === 'external_undeclared'
      ) {
        continue;
      }

      const specifier = imp.module
        ? (imp.level > 0 ? '.'.repeat(imp.level) + imp.module : imp.module)
        : '.'.repeat(imp.level);

      if (res.status === 'resolved' && (res.targetPath || (res.submoduleTargets && res.submoduleTargets.length > 0))) {
        const resolvedTargets = res.submoduleTargets && res.submoduleTargets.length > 0
          ? res.submoduleTargets
          : (res.targetPath ? [res.targetPath] : []);

        const targetNodeIds = new Set<string>();
        for (const tPath of resolvedTargets) {
          const targetNode = fileNodesByPath.get(tPath);
          if (targetNode) {
            targetNodeIds.add(targetNode.id);
            const relation = file.type === 'test' ? 'tests' : 'imports';
            edges.push({
              id: crypto.randomUUID(),
              project_id: projectId,
              scan_id: scanId,
              source_id: fileNode.id,
              target_id: targetNode.id,
              relation,
              status: 'resolved',
              confidence: 'confirmed',
              evidence_json: JSON.stringify({
                file: file.path,
                line_start: imp.line,
                line_end: imp.line,
                specifier,
              }),
              meta_json: JSON.stringify({
                lazy: imp.lazy,
                typeOnly: imp.typeCheckingOnly,
                conditional: imp.conditional !== 'none',
                symbolOnly: res.symbolOnly,
              }),
            });
          }
        }

        // Implicit targets (__init__.py)
        if (res.implicitTargets) {
          for (const implicit of res.implicitTargets) {
            const implicitNode = fileNodesByPath.get(implicit);
            if (implicitNode && !targetNodeIds.has(implicitNode.id)) {
              edges.push({
                id: crypto.randomUUID(),
                project_id: projectId,
                scan_id: scanId,
                source_id: fileNode.id,
                target_id: implicitNode.id,
                relation: 'imports',
                status: 'resolved',
                confidence: 'confirmed',
                evidence_json: JSON.stringify({
                  file: file.path,
                  line_start: imp.line,
                  line_end: imp.line,
                  specifier,
                  implicit: true,
                }),
                meta_json: JSON.stringify({
                  lazy: imp.lazy,
                  typeOnly: imp.typeCheckingOnly,
                  conditional: imp.conditional !== 'none',
                }),
              });
            }
          }
        }
      } else if (res.status === 'unresolved') {
        edges.push({
          id: crypto.randomUUID(),
          project_id: projectId,
          scan_id: scanId,
          source_id: fileNode.id,
          target_id: fileNode.id,
          relation: 'imports',
          status: 'unresolved',
          confidence: 'likely',
          evidence_json: JSON.stringify({
            file: file.path,
            line_start: imp.line,
            line_end: imp.line,
            specifier,
            reason: res.reason,
          }),
          meta_json: JSON.stringify({
            lazy: imp.lazy,
            typeOnly: imp.typeCheckingOnly,
            conditional: imp.conditional !== 'none',
          }),
        });
      } else if (res.status === 'possible') {
        edges.push({
          id: crypto.randomUUID(),
          project_id: projectId,
          scan_id: scanId,
          source_id: fileNode.id,
          target_id: fileNode.id,
          relation: 'imports',
          status: 'possible',
          confidence: 'hypothesis',
          evidence_json: JSON.stringify({
            file: file.path,
            line_start: imp.line,
            line_end: imp.line,
            specifier,
            reason: res.reason,
          }),
          meta_json: JSON.stringify({
            lazy: imp.lazy,
            typeOnly: imp.typeCheckingOnly,
            conditional: imp.conditional !== 'none',
          }),
        });
      }
    }
  }

  // 8. Create API Call Edges ('calls')
  // Detect proxy prefix from package.json or frontend config
  let proxyPrefix = '';
  for (const f of effectiveFiles) {
    if (f.path.endsWith('package.json') && f.content) {
      try {
        const pkg = JSON.parse(f.content);
        if (typeof pkg.proxy === 'string') {
          try {
            const u = new URL(pkg.proxy);
            proxyPrefix = u.pathname.replace(/\/+$/, '');
          } catch {
            const trimmed = pkg.proxy.trim().replace(/\/+$/, '');
            if (trimmed.startsWith('/')) proxyPrefix = trimmed;
            else if (trimmed.includes('://')) {
              const idx = trimmed.indexOf('://');
              const pathIdx = trimmed.indexOf('/', idx + 3);
              if (pathIdx !== -1) proxyPrefix = trimmed.slice(pathIdx);
            }
          }
        }
      } catch {}
    }
  }

  for (const file of effectiveFiles) {
    const parsed = parsedFilesByPath.get(file.path);
    if (!parsed || parsed.apiCalls.length === 0) continue;

    const fileNode = fileNodesByPath.get(file.path)!;

    const recordedApiCalls: {
      method: string;
      url: string | null;
      line: number;
      matched: boolean;
      accessedKeys?: Array<{ key: string; line: number; depth: number }>;
    }[] = [];

    for (const apiCall of parsed.apiCalls) {
      if (apiCall.isRuntimeBuilt) {
        // Runtime-built URL (e.g. baseUrl + id): unresolved edge
        edges.push({
          id: crypto.randomUUID(),
          project_id: projectId,
          scan_id: scanId,
          source_id: fileNode.id,
          target_id: fileNode.id,
          relation: 'calls',
          status: 'unresolved',
          confidence: 'hypothesis',
          evidence_json: JSON.stringify({
            file: file.path,
            line_start: apiCall.line,
            line_end: apiCall.line,
            type: 'runtime_url_unresolved',
          }),
        });
        recordedApiCalls.push({
          method: apiCall.method || 'GET',
          url: apiCall.url ?? null,
          line: apiCall.line,
          matched: false,
          accessedKeys: apiCall.accessedKeys,
        });
        continue;
      }

      if (!apiCall.url) {
        recordedApiCalls.push({
          method: apiCall.method || 'GET',
          url: null,
          line: apiCall.line,
          matched: false,
          accessedKeys: apiCall.accessedKeys,
        });
        continue;
      }

      // Normalize url
      const callUrl = apiCall.url.trim().replace(/\/+$/, '') || '/';
      const callMethod = (apiCall.method || 'GET').toUpperCase();

      const candidateUrls = [callUrl];
      if (proxyPrefix && !callUrl.startsWith(proxyPrefix)) {
        candidateUrls.push(path.posix.join(proxyPrefix, callUrl));
      } else if (!callUrl.startsWith('/api') && apiNodes.some((a) => a.path.startsWith('/api'))) {
        candidateUrls.push(path.posix.join('/api', callUrl));
      }

      // Helper to check HTTP method compatibility
      const checkMethodMatch = (api: GraphNode): boolean => {
        let apiMethod = 'ANY';
        try {
          const m = JSON.parse(api.meta_json || '{}');
          if (m.method) apiMethod = m.method.toUpperCase();
        } catch {}
        return apiMethod === 'ANY' || apiMethod === callMethod;
      };

      let matchedNode: GraphNode | undefined = undefined;
      let matchStatus: 'resolved' | 'possible' = 'resolved';
      let matchConfidence: 'confirmed' | 'likely' = 'confirmed';

      for (const cand of candidateUrls) {
        // 1. Exact match against API nodes
        const exact = apiNodes.find((api) => {
          const normApiPath = api.path.trim().replace(/\/+$/, '') || '/';
          return normApiPath === cand && checkMethodMatch(api);
        });
        if (exact) {
          matchedNode = exact;
          matchStatus = 'resolved';
          matchConfidence = 'confirmed';
          break;
        }

        // 2. Parametric match (e.g. route /api/notices/:id matching /api/notices/123)
        const param = apiNodes.find((api) => {
          if (!api.path.includes(':')) return false;
          if (!checkMethodMatch(api)) return false;
          const regexStr = '^' + api.path.replace(/:[a-zA-Z0-9_]+/g, '[^/]+') + '$';
          const regex = new RegExp(regexStr);
          return regex.test(cand);
        });
        if (param) {
          matchedNode = param;
          matchStatus = 'possible';
          matchConfidence = 'likely';
          break;
        }
      }

      if (matchedNode) {
        edges.push({
          id: crypto.randomUUID(),
          project_id: projectId,
          scan_id: scanId,
          source_id: fileNode.id,
          target_id: matchedNode.id,
          relation: 'calls',
          status: matchStatus,
          confidence: matchConfidence,
          evidence_json: JSON.stringify({
            file: file.path,
            line_start: apiCall.line,
            line_end: apiCall.line,
            url: apiCall.url,
            method: apiCall.method,
          }),
        });
        recordedApiCalls.push({
          method: apiCall.method || 'GET',
          url: apiCall.url ?? null,
          line: apiCall.line,
          matched: true,
          accessedKeys: apiCall.accessedKeys,
        });
        continue;
      }

      // Non-matching calls (e.g. /api/notice/list): creates no resolved link
      recordedApiCalls.push({
        method: apiCall.method || 'GET',
        url: apiCall.url ?? null,
        line: apiCall.line,
        matched: false,
        accessedKeys: apiCall.accessedKeys,
      });
    }

    if (recordedApiCalls.length > 0) {
      const existingMeta = JSON.parse(fileNode.meta_json || '{}');
      existingMeta.apiCalls = recordedApiCalls;
      fileNode.meta_json = JSON.stringify(existingMeta);
    }
  }

  // 9. Summary Counts
  const unresolvedCount = edges.filter((e) => e.status === 'unresolved').length;
  let notes = `Analyzed ${files.length} files: ${nodes.length} nodes, ${edges.length} edges (${unresolvedCount} unresolved).`;
  if (syntaxErrors.length > 0) {
    notes += ` Syntax errors in: ${syntaxErrors.map((s) => s.split(':')[0]).join(', ')}.`;
  }

  return {
    nodes,
    edges,
    filesTotal: files.length,
    filesSkipped: 0,
    unresolvedCount,
    notes,
  };
}
