/**
 * backend/src/checks/hygiene/ci_no_tests.ts
 *
 * Rule: `ci_no_tests` (severity: low, confidence: hypothesis)
 * Flags CI configurations that exist but do not run any automated test commands.
 */

import crypto from 'node:crypto';
import path from 'node:path';
import type { CheckContext, CheckFinding } from '../types.js';
import { isCiFile } from './ci_missing.js';
import { parseCiFile } from '../../analysis/extractors/ciParser.js';

export function checkCiNoTests(context: CheckContext): CheckFinding[] {
  const { projectId, scanId, files, nodes } = context;
  const findings: CheckFinding[] = [];
  const nodeMapByPath = new Map(nodes.map((n) => [n.path, n]));

  const ciFiles = files.filter((f) => isCiFile(f.path));
  if (ciFiles.length === 0) {
    // If no CI files exist, ci_missing triggers instead
    return findings;
  }

  let anyCiRunsTests = false;

  for (const ciFile of ciFiles) {
    if (!ciFile.content) continue;
    const parsed = parseCiFile(ciFile.content);
    if (parsed.hasTestCommand) {
      anyCiRunsTests = true;
      break;
    }
  }

  if (!anyCiRunsTests) {
    const firstCi = ciFiles[0];
    const ciNode = nodeMapByPath.get(firstCi.path);
    const token = path.posix.basename(firstCi.path);

    findings.push({
      id: crypto.randomUUID(),
      project_id: projectId,
      scan_id: scanId,
      rule_id: 'ci_no_tests',
      title: 'CI workflow may not execute automated tests',
      summary: `CI workflow ${firstCi.path} exists but does not execute any automated test commands in its run steps.`,
      severity: 'low',
      confidence: 'hypothesis',
      verification: 'not_tested',
      evidence_json: JSON.stringify([
        {
          file: firstCi.path,
          line_start: 1,
          line_end: 1,
          token,
          specifier: token,
        },
      ]),
      node_ids_json: JSON.stringify(ciNode ? [ciNode.id] : []),
      likely_cause: 'missing_ci_test_step',
      not_confirmed: 'Tests may be executed in a separate matrix job, custom container entrypoint, or scheduled run.',
    });
  }

  return findings;
}
