/**
 * backend/src/checks/hygiene/docker_latest.ts
 *
 * Rule: `docker_latest` (severity: low, confidence: hypothesis)
 * Flags Dockerfile FROM instructions using untagged or :latest base images.
 */

import crypto from 'node:crypto';
import path from 'node:path';
import type { CheckContext, CheckFinding } from '../types.js';
import { parseDockerfile } from '../../analysis/extractors/dockerParser.js';

export function isDockerfile(filePath: string): boolean {
  const base = path.posix.basename(filePath).toLowerCase();
  return (
    base === 'dockerfile' ||
    base.startsWith('dockerfile.') ||
    base.endsWith('.dockerfile')
  );
}

export function checkDockerLatest(context: CheckContext): CheckFinding[] {
  const { projectId, scanId, files, nodes } = context;
  const findings: CheckFinding[] = [];
  const nodeMapByPath = new Map(nodes.map((n) => [n.path, n]));

  const dockerFiles = files.filter((f) => isDockerfile(f.path));

  for (const docFile of dockerFiles) {
    if (!docFile.content) continue;
    const instructions = parseDockerfile(docFile.content);
    const docNode = nodeMapByPath.get(docFile.path);

    for (const inst of instructions) {
      if (inst.isLatestOrUntagged) {
        findings.push({
          id: crypto.randomUUID(),
          project_id: projectId,
          scan_id: scanId,
          rule_id: 'docker_latest',
          title: `Dockerfile base image may use :latest or untagged version`,
          summary: `Dockerfile ${docFile.path} uses base image "${inst.image}" without a pinned version tag at line ${inst.line}.`,
          severity: 'low',
          confidence: 'hypothesis',
          verification: 'not_tested',
          evidence_json: JSON.stringify([
            {
              file: docFile.path,
              line_start: inst.line,
              line_end: inst.line,
              token: inst.image,
              specifier: inst.image,
            },
          ]),
          node_ids_json: JSON.stringify(docNode ? [docNode.id] : []),
          likely_cause: 'unpinned_docker_base_image',
          not_confirmed: 'May be intended for local development builds.',
        });
      }
    }
  }

  return findings;
}
