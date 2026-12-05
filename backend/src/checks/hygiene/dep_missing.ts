/**
 * backend/src/checks/hygiene/dep_missing.ts
 *
 * Rule: `dep_missing` (severity: low, confidence: hypothesis)
 * Flags external packages imported in source code that are missing from declared dependencies.
 * JS: Workspace-aware nearest ancestor package.json lookup.
 * Python: Flags external_undeclared imports, or single note if no dependency file exists.
 */

import crypto from 'node:crypto';
import path from 'node:path';
import type { CheckContext, CheckFinding } from '../types.js';
import { parsePackageJson, type ParsedPackageJson } from '../../analysis/extractors/packageJson.js';
import { collectFileImports } from '../../analysis/extractors/importCollector.js';
import { extractPythonImports } from '../../analysis/python/extractImports.js';
import {
  resolvePythonImport,
  parseDeclaredDependencies,
  detectPythonRoots,
} from '../../analysis/python/resolveImports.js';

export function checkDepMissing(context: CheckContext): CheckFinding[] {
  const { projectId, scanId, files, nodes } = context;
  const findings: CheckFinding[] = [];
  const nodeMapByPath = new Map(nodes.map((n) => [n.path, n]));

  // --- 1. JAVASCRIPT / TYPESCRIPT ---
  const packageJsonFiles = files.filter((f) => path.posix.basename(f.path) === 'package.json');
  const parsedPackageJsons = new Map<string, ParsedPackageJson>();

  for (const pkgFile of packageJsonFiles) {
    if (pkgFile.content) {
      const parsed = parsePackageJson(pkgFile.content);
      if (parsed.parseOk) {
        parsedPackageJsons.set(pkgFile.path, parsed);
      }
    }
  }

  // Find root package.json (top-level or shortest path)
  let rootPkgJson: ParsedPackageJson | undefined;
  let rootPkgPath = '';
  for (const [p, parsed] of parsedPackageJsons) {
    if (!rootPkgJson || p.split('/').length < rootPkgPath.split('/').length) {
      rootPkgJson = parsed;
      rootPkgPath = p;
    }
  }

  const rootHasWorkspaces = Boolean(rootPkgJson?.workspaces && rootPkgJson.workspaces.length > 0);

  // Helper to find nearest ancestor package.json for a file path
  function findNearestPackageJson(filePath: string): { parsed: ParsedPackageJson; path: string } | null {
    let currentDir = path.posix.dirname(filePath);
    while (currentDir !== '.' && currentDir !== '' && currentDir !== '/') {
      const candidate = `${currentDir}/package.json`;
      if (parsedPackageJsons.has(candidate)) {
        return { parsed: parsedPackageJsons.get(candidate)!, path: candidate };
      }
      currentDir = path.posix.dirname(currentDir);
    }
    if (parsedPackageJsons.has('package.json')) {
      return { parsed: parsedPackageJsons.get('package.json')!, path: 'package.json' };
    }
    return rootPkgJson ? { parsed: rootPkgJson, path: rootPkgPath } : null;
  }

  const jsCodeFiles = files.filter((f) => /\.[mc]?[jt]sx?$/i.test(f.path));
  // Track reported (file:package) pairs to prevent duplicate findings for repeated imports in the same file
  const reportedJsPairs = new Set<string>();

  for (const codeFile of jsCodeFiles) {
    const imports = collectFileImports(codeFile);
    const nearest = findNearestPackageJson(codeFile.path);
    if (!nearest) continue;

    for (const imp of imports) {
      if (!imp.packageName || imp.isBuiltin || imp.isRelativeOrAlias) {
        continue;
      }

      const pkgName = imp.packageName;
      const dedupeKey = `${codeFile.path}:${pkgName}`;
      if (reportedJsPairs.has(dedupeKey)) continue;

      // Check if declared in nearest package.json
      let declaredInNearest =
        Boolean(nearest.parsed.dependencies[pkgName]) ||
        Boolean(nearest.parsed.devDependencies[pkgName]) ||
        Boolean(nearest.parsed.peerDependencies[pkgName]) ||
        Boolean(nearest.parsed.optionalDependencies[pkgName]);

      // Check known companion packages (e.g. react-router provided by react-router-dom)
      if (!declaredInNearest) {
        if (pkgName === 'react-router' && (nearest.parsed.dependencies['react-router-dom'] || nearest.parsed.devDependencies['react-router-dom'])) {
          declaredInNearest = true;
        }
      }

      // Check root package.json as well (monorepo hoisting / root dependency fallback)
      let declaredInRoot = false;
      if (rootPkgJson && rootPkgJson !== nearest.parsed) {
        declaredInRoot =
          Boolean(rootPkgJson.dependencies[pkgName]) ||
          Boolean(rootPkgJson.devDependencies[pkgName]) ||
          Boolean(rootPkgJson.peerDependencies[pkgName]) ||
          Boolean(rootPkgJson.optionalDependencies[pkgName]);
        if (!declaredInRoot && pkgName === 'react-router') {
          if (rootPkgJson.dependencies['react-router-dom'] || rootPkgJson.devDependencies['react-router-dom']) {
            declaredInRoot = true;
          }
        }
      }

      if (!declaredInNearest && !declaredInRoot) {
        reportedJsPairs.add(dedupeKey);
        const fileNode = nodeMapByPath.get(codeFile.path);

        findings.push({
          id: crypto.randomUUID(),
          project_id: projectId,
          scan_id: scanId,
          rule_id: 'dep_missing',
          title: `"${pkgName}" may be missing from dependencies`,
          summary: `Package "${pkgName}" is imported in ${codeFile.path} (line ${imp.line}) but is not declared in dependencies of ${nearest.path}.`,
          severity: 'low',
          confidence: 'hypothesis',
          verification: 'not_tested',
          evidence_json: JSON.stringify([
            {
              file: codeFile.path,
              line_start: imp.line,
              line_end: imp.line,
              token: pkgName,
              specifier: pkgName,
            },
          ]),
          node_ids_json: JSON.stringify(fileNode ? [fileNode.id] : []),
          likely_cause: 'missing_dependency',
          not_confirmed: 'May be provided globally, injected by build bundler, or resolved via monorepo hoisting.',
        });
      }
    }
  }

  // --- 2. PYTHON ---
  const pyFiles = files.filter((f) => f.path.endsWith('.py'));
  if (pyFiles.length > 0) {
    const fileContentMap = new Map<string, string>();
    for (const f of files) {
      if (f.content) fileContentMap.set(f.path, f.content);
    }

    const declaredPythonDeps = parseDeclaredDependencies(fileContentMap);
    const pythonRoots = detectPythonRoots(new Set(files.map((f) => f.path)));
    const allFilePathsSet = new Set(files.map((f) => f.path));

    // Check if ANY python dependency file exists
    const hasPythonDepFile = files.some((f) => {
      const base = path.posix.basename(f.path).toLowerCase();
      return (
        base === 'requirements.txt' ||
        (base.startsWith('requirements') && base.endsWith('.txt')) ||
        base === 'pyproject.toml' ||
        base === 'setup.py' ||
        base === 'pipfile'
      );
    });

    if (!hasPythonDepFile) {
      // Only flag if external (non-stdlib, non-internal) imports actually exist in the code
      let firstExtFile: typeof pyFiles[0] | null = null;

      for (const pyFile of pyFiles) {
        if (!pyFile.content) continue;
        try {
          const extRes = extractPythonImports(pyFile.content, pyFile.path);
          for (const imp of extRes.imports) {
            const res = resolvePythonImport(imp, pyFile.path, {
              files: allFilePathsSet,
              declaredDeps: declaredPythonDeps,
              roots: pythonRoots,
            });
            if (res.status === 'external_undeclared') {
              firstExtFile = pyFile;
              break;
            }
          }
        } catch {}
        if (firstExtFile) break;
      }

      if (firstExtFile) {
        const firstNode = nodeMapByPath.get(firstExtFile.path);
        findings.push({
          id: crypto.randomUUID(),
          project_id: projectId,
          scan_id: scanId,
          rule_id: 'dep_missing',
          title: 'no dependency file found',
          summary: 'No Python dependency declaration file (requirements.txt, pyproject.toml, Pipfile, setup.py) was found in the project.',
          severity: 'low',
          confidence: 'hypothesis',
          verification: 'not_tested',
          evidence_json: JSON.stringify([
            {
              file: firstExtFile.path,
              line_start: 1,
              line_end: 1,
              token: 'no_dependency_file',
              specifier: 'no_dependency_file',
            },
          ]),
          node_ids_json: JSON.stringify(firstNode ? [firstNode.id] : []),
          likely_cause: 'missing_dependency_manifest',
          not_confirmed: 'Dependencies may be installed in local environment or managed externally.',
        });
      }
    } else {
      // Dependencies exist: inspect imports and flag external_undeclared
      const reportedPyPairs = new Set<string>();

      for (const pyFile of pyFiles) {
        if (!pyFile.content) continue;
        try {
          const extRes = extractPythonImports(pyFile.content, pyFile.path);
          for (const imp of extRes.imports) {
            const res = resolvePythonImport(imp, pyFile.path, {
              files: allFilePathsSet,
              declaredDeps: declaredPythonDeps,
              roots: pythonRoots,
            });

            if (res.status === 'external_undeclared') {
              const topModule = imp.module ? imp.module.split('.')[0] : 'unknown';
              const dedupeKey = `${pyFile.path}:${topModule}`;
              if (reportedPyPairs.has(dedupeKey)) continue;
              reportedPyPairs.add(dedupeKey);

              const pyNode = nodeMapByPath.get(pyFile.path);
              findings.push({
                id: crypto.randomUUID(),
                project_id: projectId,
                scan_id: scanId,
                rule_id: 'dep_missing',
                title: `"${topModule}" may be missing from dependencies`,
                summary: `Python package "${topModule}" is imported in ${pyFile.path} (line ${imp.line}) but is not declared in project dependency files.`,
                severity: 'low',
                confidence: 'hypothesis',
                verification: 'not_tested',
                evidence_json: JSON.stringify([
                  {
                    file: pyFile.path,
                    line_start: imp.line,
                    line_end: imp.line,
                    token: topModule,
                    specifier: topModule,
                  },
                ]),
                node_ids_json: JSON.stringify(pyNode ? [pyNode.id] : []),
                likely_cause: 'missing_dependency',
                not_confirmed: 'May be provided by system packages, virtual environment, or parent application.',
              });
            }
          }
        } catch {}
      }
    }
  }

  return findings;
}
