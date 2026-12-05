/**
 * backend/src/checks/hygiene/test_script_missing.ts
 *
 * Rule: `test_script_missing` (severity: low, confidence: hypothesis)
 * Flags projects with test files where package.json lacks a configured "test" script.
 */

import crypto from 'node:crypto';
import path from 'node:path';
import type { CheckContext, CheckFinding } from '../types.js';
import { parsePackageJson } from '../../analysis/extractors/packageJson.js';

export function isTestFile(filePath: string): boolean {
  const norm = filePath.replace(/\\/g, '/').toLowerCase();
  return (
    /\.(test|spec)\.[a-z0-9]+$/i.test(norm) ||
    norm.includes('__tests__') ||
    norm.includes('/tests/') ||
    norm.startsWith('tests/') ||
    norm.includes('/test/') ||
    norm.startsWith('test/') ||
    /(^|\/)test_[^/]+\.py$/i.test(norm) ||
    norm.endsWith('_test.py')
  );
}

export function checkTestScriptMissing(context: CheckContext): CheckFinding[] {
  const { projectId, scanId, files, nodes } = context;
  const findings: CheckFinding[] = [];
  const nodeMapByPath = new Map(nodes.map((n) => [n.path, n]));

  // Check if project has test files
  const hasTestFiles = files.some((f) => isTestFile(f.path));
  if (!hasTestFiles) {
    return findings;
  }

  // Find root package.json
  const packageJsonFiles = files.filter((f) => path.posix.basename(f.path) === 'package.json');
  if (packageJsonFiles.length === 0) {
    return findings;
  }

  const rootPkg = packageJsonFiles.reduce((best, cur) =>
    cur.path.split('/').length < best.path.split('/').length ? cur : best
  );

  if (!rootPkg.content) return findings;
  const parsed = parsePackageJson(rootPkg.content);
  if (!parsed.parseOk) return findings;

  const testScript = parsed.scripts.test;
  const isDefaultEcho =
    testScript &&
    (testScript.command.includes('Error: no test specified') ||
      testScript.command.trim() === 'exit 1' ||
      testScript.command.trim() === '');

  const isMissingOrUnconfigured = !testScript || isDefaultEcho;

  if (isMissingOrUnconfigured) {
    const pkgNode = nodeMapByPath.get(rootPkg.path);
    const line = testScript ? testScript.line : (parsed.scriptsLine || 1);

    findings.push({
      id: crypto.randomUUID(),
      project_id: projectId,
      scan_id: scanId,
      rule_id: 'test_script_missing',
      title: 'Test script may be missing from package.json',
      summary: `The project contains automated test files, but ${rootPkg.path} does not define a configured "test" script.`,
      severity: 'low',
      confidence: 'hypothesis',
      verification: 'not_tested',
      evidence_json: JSON.stringify([
        {
          file: rootPkg.path,
          line_start: line,
          line_end: line,
          token: 'test',
          specifier: 'test',
        },
      ]),
      node_ids_json: JSON.stringify(pkgNode ? [pkgNode.id] : []),
      likely_cause: 'missing_test_script',
      not_confirmed: 'Test suite may be invoked directly through global test runner CLI.',
    });
  }

  return findings;
}
