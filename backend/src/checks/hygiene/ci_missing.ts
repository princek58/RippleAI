/**
 * backend/src/checks/hygiene/ci_missing.ts
 *
 * Rule: `ci_missing` (severity: low, confidence: hypothesis)
 * Flags code projects that lack any CI/CD workflow definitions.
 */

import crypto from 'node:crypto';
import path from 'node:path';
import type { CheckContext, CheckFinding } from '../types.js';

export function isCiFile(filePath: string): boolean {
  const norm = filePath.replace(/\\/g, '/').toLowerCase();
  if (norm.startsWith('.github/workflows/') && (norm.endsWith('.yml') || norm.endsWith('.yaml'))) {
    return true;
  }
  const base = path.posix.basename(norm);
  if (base === '.gitlab-ci.yml' || base === 'azure-pipelines.yml' || base === 'jenkinsfile') {
    return true;
  }
  if (norm.startsWith('.circleci/') && (norm.endsWith('config.yml') || norm.endsWith('config.yaml'))) {
    return true;
  }
  return false;
}

export function checkCiMissing(context: CheckContext): CheckFinding[] {
  const { projectId, scanId, files, nodes } = context;
  const findings: CheckFinding[] = [];
  const nodeMapByPath = new Map(nodes.map((n) => [n.path, n]));

  // Check if any CI file exists
  const hasCi = files.some((f) => isCiFile(f.path));
  if (hasCi) {
    return findings;
  }

  // Only check projects that contain package manifests
  const hasManifest = files.some((f) => {
    const base = path.posix.basename(f.path).toLowerCase();
    return (
      base === 'package.json' ||
      base === 'requirements.txt' ||
      base === 'pyproject.toml' ||
      base === 'setup.py' ||
      base === 'pipfile'
    );
  });

  if (!hasManifest) {
    return findings;
  }

  // Anchor to root manifest or first file
  const anchorFile =
    files.find((f) => path.posix.basename(f.path).toLowerCase() === 'package.json') ||
    files.find((f) => path.posix.basename(f.path).toLowerCase() === 'requirements.txt') ||
    files.find((f) => path.posix.basename(f.path).toLowerCase() === 'pyproject.toml') ||
    files[0];

  if (!anchorFile) return findings;

  const anchorNode = nodeMapByPath.get(anchorFile.path);

  findings.push({
    id: crypto.randomUUID(),
    project_id: projectId,
    scan_id: scanId,
    rule_id: 'ci_missing',
    title: 'CI/CD configuration may be missing',
    summary: 'No CI/CD workflow configuration (.github/workflows, .gitlab-ci.yml, azure-pipelines.yml, Jenkinsfile, .circleci/config.yml) was found in the project.',
    severity: 'low',
    confidence: 'hypothesis',
    verification: 'not_tested',
    evidence_json: JSON.stringify([
      {
        file: anchorFile.path,
        line_start: 1,
        line_end: 1,
        token: 'ci',
        specifier: 'ci',
      },
    ]),
    node_ids_json: JSON.stringify(anchorNode ? [anchorNode.id] : []),
    likely_cause: 'missing_ci_configuration',
    not_confirmed: 'CI may be hosted externally, run via local pre-commit hooks, or managed via enterprise dashboard.',
  });

  return findings;
}
