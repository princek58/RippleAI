/**
 * backend/src/checks/hygiene/dep_unused.ts
 *
 * Rule: `dep_unused` (severity: low, confidence: hypothesis)
 * Flags declared dependencies that appear unused in application source files.
 * JS: Inspects `dependencies` only (ignores `devDependencies`).
 * Python: Inspects `requirements*.txt` / `pyproject.toml` (ignores test/build tooling).
 */

import crypto from 'node:crypto';
import path from 'node:path';
import type { CheckContext, CheckFinding } from '../types.js';
import { parsePackageJson } from '../../analysis/extractors/packageJson.js';
import { collectFileImports } from '../../analysis/extractors/importCollector.js';
import { extractPythonImports } from '../../analysis/python/extractImports.js';
import { KNOWN_IMPORT_ALIASES, normalizePackageName } from '../../analysis/python/resolveImports.js';

// Standard JS plugin/config patterns that are loaded dynamically
const JS_PLUGIN_CONFIG_PATTERN = /^(?:eslint-plugin-|eslint-config-|babel-preset-|babel-plugin-|prettier-plugin-|postcss-|@babel\/preset-|@babel\/plugin-|tailwindcss)/i;

// Standard JS runtime/compiler helpers and runners not directly imported in source
const JS_TOOLING_HELPERS = new Set([
  'tslib',
  'typescript',
  'ts-node',
  'esbuild',
  'webpack',
  'rollup',
  'vite',
  'next',
]);

// Standard Python tooling/runner dependencies that are invoked via CLI, not imported
const PYTHON_TOOLING_PACKAGES = new Set([
  'pytest',
  'setuptools',
  'wheel',
  'pip',
  'flake8',
  'black',
  'isort',
  'mypy',
  'tox',
  'coverage',
  'gunicorn',
  'uvicorn',
  'celery',
  'invoke',
  'twine',
  'httpie',
  'alembic',
  'dotenv-cli',
  'pip-tools',
  'pipreqs',
  'pipenv',
  'poetry',
  'flit',
  'hatch',
  'nox',
  'pre-commit',
]);

// Standard database drivers loaded dynamically via URI strings
const PYTHON_DB_DRIVERS = new Set([
  'psycopg2',
  'psycopg2-binary',
  'pymysql',
  'mysqlclient',
  'asyncpg',
  'databases',
]);

export function checkDepUnused(context: CheckContext): CheckFinding[] {
  const { projectId, scanId, files, nodes } = context;
  const findings: CheckFinding[] = [];
  const nodeMapByPath = new Map(nodes.map((n) => [n.path, n]));

  // --- 1. JAVASCRIPT / TYPESCRIPT ---
  const packageJsonFiles = files.filter((f) => path.posix.basename(f.path) === 'package.json');

  if (packageJsonFiles.length > 0) {
    // Collect all JS/TS imported packages
    const allImportedJsPackages = new Set<string>();
    const codeFiles = files.filter((f) => /\.[mc]?[jt]sx?$/i.test(f.path));

    for (const codeFile of codeFiles) {
      const imps = collectFileImports(codeFile);
      for (const imp of imps) {
        if (imp.packageName) {
          allImportedJsPackages.add(imp.packageName);
        }
      }
    }

    // Collect config file contents to check for string references
    const configFiles = files.filter((f) => {
      const base = path.posix.basename(f.path).toLowerCase();
      return (
        base.includes('config.') ||
        base.startsWith('.babel') ||
        base.startsWith('.eslint') ||
        base.startsWith('.prettier') ||
        base === 'tsconfig.json'
      );
    });

    for (const pkgFile of packageJsonFiles) {
      if (!pkgFile.content) continue;
      const parsed = parsePackageJson(pkgFile.content);
      if (!parsed.parseOk) continue;

      // Concatenate scripts to check for CLI bin usage
      const scriptCommands = Object.values(parsed.scripts)
        .map((s) => s.command)
        .join(' ');

      // Inspect runtime dependencies ONLY (ignore devDependencies)
      for (const [depName, depInfo] of Object.entries(parsed.dependencies)) {
        // Exclusions:
        // a) @types/* packages
        if (depName.startsWith('@types/')) continue;

        // b) Config/plugin patterns
        if (JS_PLUGIN_CONFIG_PATTERN.test(depName)) continue;

        // b2) Standard JS compiler/runtime helpers (e.g. tslib)
        if (JS_TOOLING_HELPERS.has(depName)) continue;

        // b3) Companion packages: react-router-dom provides react-router
        if (depName === 'react-router-dom' && allImportedJsPackages.has('react-router')) continue;

        // c) Tooling referenced in package.json scripts
        const depRegex = new RegExp(`\\b${depName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
        if (depRegex.test(scriptCommands)) continue;

        // d) Referenced inside config files
        let referencedInConfig = false;
        for (const cfg of configFiles) {
          if (cfg.content && cfg.content.includes(depName)) {
            referencedInConfig = true;
            break;
          }
        }
        if (referencedInConfig) continue;

        // e) Check if imported in code
        if (!allImportedJsPackages.has(depName)) {
          const pkgNode = nodeMapByPath.get(pkgFile.path);
          findings.push({
            id: crypto.randomUUID(),
            project_id: projectId,
            scan_id: scanId,
            rule_id: 'dep_unused',
            title: `"${depName}" may be unused`,
            summary: `Package "${depName}" is declared in dependencies of ${pkgFile.path} (line ${depInfo.line}) but is never imported or required in scanned files.`,
            severity: 'low',
            confidence: 'hypothesis',
            verification: 'not_tested',
            evidence_json: JSON.stringify([
              {
                file: pkgFile.path,
                line_start: depInfo.line,
                line_end: depInfo.line,
                token: depName,
                specifier: depName,
              },
            ]),
            node_ids_json: JSON.stringify(pkgNode ? [pkgNode.id] : []),
            likely_cause: 'unused_dependency',
            not_confirmed: 'Automated static hypothesis; runtime usage or dynamic imports not verified.',
          });
        }
      }
    }
  }

  // --- 2. PYTHON ---
  const pythonFiles = files.filter((f) => f.path.endsWith('.py'));
  const allImportedPythonModules = new Set<string>();

  for (const pyFile of pythonFiles) {
    if (!pyFile.content) continue;
    try {
      const extRes = extractPythonImports(pyFile.content, pyFile.path);
      for (const imp of extRes.imports) {
        if (imp.module) {
          const topLevel = imp.module.split('.')[0].toLowerCase();
          allImportedPythonModules.add(topLevel);
        }
      }
    } catch {}
  }

  // Inspect requirements*.txt
  const reqFiles = files.filter((f) => {
    const base = path.posix.basename(f.path).toLowerCase();
    return base === 'requirements.txt' || (base.startsWith('requirements') && base.endsWith('.txt'));
  });

  for (const reqFile of reqFiles) {
    if (!reqFile.content) continue;
    const lines = reqFile.content.split(/\r?\n/);
    const reqNode = nodeMapByPath.get(reqFile.path);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lineNum = i + 1;
      const trimmed = line.trim();

      // Skip comments, empty lines, and options (-r, -i, etc.)
      if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('-')) {
        continue;
      }

      // Match package name before version operators ==, >=, <=, ~=, !=, <, > or extras [
      const match = trimmed.match(/^([a-zA-Z0-9_\-\.]+)/);
      if (!match) continue;

      const rawPkg = match[1];
      const normPkg = normalizePackageName(rawPkg);

      // Exclusions: tooling, database connection drivers, and pytest-*
      if (
        PYTHON_TOOLING_PACKAGES.has(normPkg) ||
        PYTHON_DB_DRIVERS.has(normPkg) ||
        normPkg.startsWith('pytest-')
      ) {
        continue;
      }

      // Check aliases: e.g. pillow -> pil, pyyaml -> yaml, python-dotenv -> dotenv
      const moduleName = KNOWN_IMPORT_ALIASES[normPkg] || normPkg.replace(/-/g, '_');
      const directImported = allImportedPythonModules.has(normPkg) || allImportedPythonModules.has(moduleName);

      // Check reverse alias: e.g. if dependency is 'pillow', imported module might be 'pil'
      let aliasMatched = false;
      for (const [importAlias, declaredPackage] of Object.entries(KNOWN_IMPORT_ALIASES)) {
        if (
          (normalizePackageName(declaredPackage) === normPkg || normalizePackageName(importAlias) === normPkg) &&
          (allImportedPythonModules.has(importAlias.toLowerCase()) || allImportedPythonModules.has(declaredPackage.toLowerCase().replace(/-/g, '_')))
        ) {
          aliasMatched = true;
          break;
        }
      }

      if (!directImported && !aliasMatched) {
        findings.push({
          id: crypto.randomUUID(),
          project_id: projectId,
          scan_id: scanId,
          rule_id: 'dep_unused',
          title: `"${rawPkg}" may be unused`,
          summary: `Python package "${rawPkg}" is declared in ${reqFile.path} (line ${lineNum}) but is never imported in scanned Python files.`,
          severity: 'low',
          confidence: 'hypothesis',
          verification: 'not_tested',
          evidence_json: JSON.stringify([
            {
              file: reqFile.path,
              line_start: lineNum,
              line_end: lineNum,
              token: rawPkg,
              specifier: rawPkg,
            },
          ]),
          node_ids_json: JSON.stringify(reqNode ? [reqNode.id] : []),
          likely_cause: 'unused_dependency',
          not_confirmed: 'Automated static hypothesis; runtime plugins or dynamic imports not verified.',
        });
      }
    }
  }

  return findings;
}
