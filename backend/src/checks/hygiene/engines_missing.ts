/**
 * backend/src/checks/hygiene/engines_missing.ts
 *
 * Rule: `engines_missing` (severity: low, confidence: hypothesis)
 * Flags root package.json lacking "engines.node" when no .nvmrc or .node-version exists.
 */

import crypto from 'node:crypto';
import path from 'node:path';
import type { CheckContext, CheckFinding } from '../types.js';
import { parsePackageJson } from '../../analysis/extractors/packageJson.js';

export function checkEnginesMissing(context: CheckContext): CheckFinding[] {
  const { projectId, scanId, files, nodes } = context;
  const findings: CheckFinding[] = [];
  const nodeMapByPath = new Map(nodes.map((n) => [n.path, n]));

  // Check if .nvmrc or .node-version exists anywhere in project
  const hasNodeVersionFile = files.some((f) => {
    const base = path.posix.basename(f.path).toLowerCase();
    return base === '.nvmrc' || base === '.node-version';
  });

  if (hasNodeVersionFile) {
    return findings;
  }

  // Find root package.json
  const packageJsonFiles = files.filter((f) => path.posix.basename(f.path) === 'package.json');
  if (packageJsonFiles.length === 0) {
    return findings;
  }

  // Pick top-level package.json
  const rootPkg = packageJsonFiles.reduce((best, cur) =>
    cur.path.split('/').length < best.path.split('/').length ? cur : best
  );

  if (!rootPkg.content) return findings;
  const parsed = parsePackageJson(rootPkg.content);
  if (!parsed.parseOk) return findings;

  const hasNodeEngine = Boolean(parsed.engines && parsed.engines.node);

  if (!hasNodeEngine) {
    const pkgNode = nodeMapByPath.get(rootPkg.path);
    findings.push({
      id: crypto.randomUUID(),
      project_id: projectId,
      scan_id: scanId,
      rule_id: 'engines_missing',
      title: 'Node engines specification may be missing',
      summary: `${rootPkg.path} does not specify "engines.node" and no .nvmrc or .node-version file was found in the project.`,
      severity: 'low',
      confidence: 'hypothesis',
      verification: 'not_tested',
      evidence_json: JSON.stringify([
        {
          file: rootPkg.path,
          line_start: 1,
          line_end: 1,
          token: 'engines',
          specifier: 'engines',
        },
      ]),
      node_ids_json: JSON.stringify(pkgNode ? [pkgNode.id] : []),
      likely_cause: 'missing_engines_spec',
      not_confirmed: 'Runtime Node version may be pinned via Dockerfile or cloud provider dashboard.',
    });
  }

  return findings;
}
