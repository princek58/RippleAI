/**
 * backend/src/checks/hygiene/lockfile_missing.ts
 *
 * Rule: `lockfile_missing` (severity: low, confidence: hypothesis)
 * Flags projects declaring dependencies without a corresponding lockfile.
 * JS: package.json with dependencies lacking package-lock.json, yarn.lock, or pnpm-lock.yaml.
 * Python: pyproject.toml or Pipfile lacking poetry.lock, Pipfile.lock, or uv.lock.
 */

import crypto from 'node:crypto';
import path from 'node:path';
import type { CheckContext, CheckFinding } from '../types.js';
import { parsePackageJson } from '../../analysis/extractors/packageJson.js';

const JS_LOCKFILE_NAMES = new Set(['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml']);
const PYTHON_LOCKFILE_NAMES = new Set(['poetry.lock', 'pipfile.lock', 'uv.lock']);

export function checkLockfileMissing(context: CheckContext): CheckFinding[] {
  const { projectId, scanId, files, nodes } = context;
  const findings: CheckFinding[] = [];
  const nodeMapByPath = new Map(nodes.map((n) => [n.path, n]));

  // Index all existing file paths
  const allFilePaths = new Set(files.map((f) => f.path.replace(/\\/g, '/')));

  // Check if any root JS lockfile exists
  const hasRootJsLockfile = Array.from(allFilePaths).some((p) => {
    const base = path.posix.basename(p);
    return JS_LOCKFILE_NAMES.has(base);
  });

  // --- 1. JAVASCRIPT / TYPESCRIPT ---
  const packageJsonFiles = files.filter((f) => path.posix.basename(f.path) === 'package.json');

  for (const pkgFile of packageJsonFiles) {
    if (!pkgFile.content) continue;
    const parsed = parsePackageJson(pkgFile.content);
    if (!parsed.parseOk) continue;

    const hasDeps =
      Object.keys(parsed.dependencies).length > 0 ||
      Object.keys(parsed.devDependencies).length > 0;

    if (!hasDeps) continue;

    const dir = path.posix.dirname(pkgFile.path);
    const hasLocalLockfile = Array.from(JS_LOCKFILE_NAMES).some((lockName) => {
      const candidate = dir === '.' || dir === '' ? lockName : `${dir}/${lockName}`;
      return allFilePaths.has(candidate);
    });

    // In a monorepo workspace, root lockfile satisfies subpackages
    if (!hasLocalLockfile && !hasRootJsLockfile) {
      const pkgNode = nodeMapByPath.get(pkgFile.path);
      findings.push({
        id: crypto.randomUUID(),
        project_id: projectId,
        scan_id: scanId,
        rule_id: 'lockfile_missing',
        title: 'Lockfile may be missing',
        summary: `${pkgFile.path} declares dependencies but no lockfile (package-lock.json, yarn.lock, pnpm-lock.yaml) was found.`,
        severity: 'low',
        confidence: 'hypothesis',
        verification: 'not_tested',
        evidence_json: JSON.stringify([
          {
            file: pkgFile.path,
            line_start: 1,
            line_end: 1,
            token: 'lockfile',
            specifier: 'lockfile',
          },
        ]),
        node_ids_json: JSON.stringify(pkgNode ? [pkgNode.id] : []),
        likely_cause: 'missing_lockfile',
        not_confirmed: 'May be generated during CI/CD build or committed to separate branch.',
      });
    }
  }

  // --- 2. PYTHON ---
  // Python requirements without lock only if pyproject.toml or Pipfile present
  const pyprojectFile = files.find((f) => path.posix.basename(f.path).toLowerCase() === 'pyproject.toml');
  const pipfileFile = files.find((f) => path.posix.basename(f.path).toLowerCase() === 'pipfile');

  if (pyprojectFile || pipfileFile) {
    const hasPythonLockfile = Array.from(allFilePaths).some((p) => {
      const base = path.posix.basename(p).toLowerCase();
      return PYTHON_LOCKFILE_NAMES.has(base);
    });

    if (!hasPythonLockfile) {
      const targetManifest = pyprojectFile || pipfileFile!;
      const manifestNode = nodeMapByPath.get(targetManifest.path);

      findings.push({
        id: crypto.randomUUID(),
        project_id: projectId,
        scan_id: scanId,
        rule_id: 'lockfile_missing',
        title: 'Lockfile may be missing',
        summary: `Python packaging manifest ${targetManifest.path} is present but lacks a lockfile (poetry.lock, Pipfile.lock, uv.lock).`,
        severity: 'low',
        confidence: 'hypothesis',
        verification: 'not_tested',
        evidence_json: JSON.stringify([
          {
            file: targetManifest.path,
            line_start: 1,
            line_end: 1,
            token: 'lockfile',
            specifier: 'lockfile',
          },
        ]),
        node_ids_json: JSON.stringify(manifestNode ? [manifestNode.id] : []),
        likely_cause: 'missing_lockfile',
        not_confirmed: 'Lockfile may be ignored by .gitignore or generated dynamically in build containers.',
      });
    }
  }

  return findings;
}
