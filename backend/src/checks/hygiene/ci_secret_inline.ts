/**
 * backend/src/checks/hygiene/ci_secret_inline.ts
 *
 * Rule: `ci_secret_inline` (severity: low, confidence: hypothesis)
 * Flags hardcoded secret literals inside CI/CD workflow files.
 * SAFETY: NEVER includes secret values in evidence or summaries.
 * Strictly exempts templated expressions (${{ secrets.* }} and ${{ env.* }}).
 */

import crypto from 'node:crypto';
import type { CheckContext, CheckFinding } from '../types.js';
import { isCiFile } from './ci_missing.js';
import { parseCiFile } from '../../analysis/extractors/ciParser.js';

export function checkCiSecretInline(context: CheckContext): CheckFinding[] {
  const { projectId, scanId, files, nodes } = context;
  const findings: CheckFinding[] = [];
  const nodeMapByPath = new Map(nodes.map((n) => [n.path, n]));

  const ciFiles = files.filter((f) => isCiFile(f.path));

  for (const ciFile of ciFiles) {
    if (!ciFile.content) continue;
    const parsed = parseCiFile(ciFile.content);
    const ciNode = nodeMapByPath.get(ciFile.path);

    for (const secret of parsed.inlineSecrets) {
      findings.push({
        id: crypto.randomUUID(),
        project_id: projectId,
        scan_id: scanId,
        rule_id: 'ci_secret_inline',
        title: 'CI workflow may contain inline secret literal',
        summary: `Suspected hardcoded credential pattern (${secret.patternName}) detected in CI file ${ciFile.path} at line ${secret.line}.`,
        severity: 'low',
        confidence: 'hypothesis',
        verification: 'not_tested',
        evidence_json: JSON.stringify([
          {
            file: ciFile.path,
            line_start: secret.line,
            line_end: secret.line,
            token: secret.patternName,
            specifier: secret.patternName,
          },
        ]),
        node_ids_json: JSON.stringify(ciNode ? [ciNode.id] : []),
        likely_cause: 'hardcoded_ci_secret',
        not_confirmed: 'May be a non-sensitive public token, test credential, or placeholder.',
      });
    }
  }

  return findings;
}
