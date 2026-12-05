/**
 * backend/src/checks/hygiene/dep_risky_version.ts
 *
 * Rule: `dep_risky_version` (severity: low, confidence: hypothesis)
 * Flags risky, unpinned, or floating version constraints in package manifests.
 * JS: `*`, `latest`, `x`, empty, unpinned URLs, or `^0.0.x` pre-1.0 ranges.
 * Python: Mixed unpinned requirements.txt entries, or `==` pins without lockfile.
 */

import crypto from 'node:crypto';
import path from 'node:path';
import type { CheckContext, CheckFinding } from '../types.js';
import { parsePackageJson } from '../../analysis/extractors/packageJson.js';

function isRiskyJsVersion(v: string): { risky: boolean; reason: string } {
  const trimmed = v.trim();
  if (!trimmed || trimmed === '*' || trimmed.toLowerCase() === 'latest' || trimmed.toLowerCase() === 'x') {
    return { risky: true, reason: 'unpinned wildcard or latest' };
  }
  // Git or HTTP URL without 40-character commit sha
  if (trimmed.startsWith('git+') || trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('git://')) {
    if (!/#[0-9a-f]{40}/i.test(trimmed)) {
      return { risky: true, reason: 'unpinned git/http URL' };
    }
  }
  // Pre-1.0 caret or tilde ranges: ^0.0.x, ~0.0.x, 0.0.x
  if (/^[\^~]?0\.0\./.test(trimmed)) {
    return { risky: true, reason: 'pre-1.0 breaking range (^0.0.x)' };
  }
  return { risky: false, reason: '' };
}

export function checkDepRiskyVersion(context: CheckContext): CheckFinding[] {
  const { projectId, scanId, files, nodes } = context;
  const findings: CheckFinding[] = [];
  const nodeMapByPath = new Map(nodes.map((n) => [n.path, n]));

  // --- 1. JAVASCRIPT / TYPESCRIPT ---
  const packageJsonFiles = files.filter((f) => path.posix.basename(f.path) === 'package.json');

  for (const pkgFile of packageJsonFiles) {
    if (!pkgFile.content) continue;
    const parsed = parsePackageJson(pkgFile.content);
    if (!parsed.parseOk) continue;
    const pkgNode = nodeMapByPath.get(pkgFile.path);

    for (const [depName, depInfo] of Object.entries(parsed.dependencies)) {
      const check = isRiskyJsVersion(depInfo.version);
      if (check.risky) {
        findings.push({
          id: crypto.randomUUID(),
          project_id: projectId,
          scan_id: scanId,
          rule_id: 'dep_risky_version',
          title: `"${depName}" may use an unpinned or risky version constraint`,
          summary: `Dependency "${depName}" specifies "${depInfo.version}" (${check.reason}) in ${pkgFile.path} (line ${depInfo.line}).`,
          severity: 'low',
          confidence: 'hypothesis',
          verification: 'not_tested',
          evidence_json: JSON.stringify([
            {
              file: pkgFile.path,
              line_start: depInfo.line,
              line_end: depInfo.line,
              token: depName,
              specifier: depInfo.version,
            },
          ]),
          node_ids_json: JSON.stringify(pkgNode ? [pkgNode.id] : []),
          likely_cause: 'unpinned_version',
          not_confirmed: 'May be intentional in libraries or development configurations.',
        });
      }
    }
  }

  // --- 2. PYTHON ---
  const reqFiles = files.filter((f) => {
    const base = path.posix.basename(f.path).toLowerCase();
    return base === 'requirements.txt' || (base.startsWith('requirements') && base.endsWith('.txt'));
  });

  for (const reqFile of reqFiles) {
    if (!reqFile.content) continue;
    const lines = reqFile.content.split(/\r?\n/);
    const reqNode = nodeMapByPath.get(reqFile.path);

    const parsedLines: Array<{ lineNum: number; pkg: string; hasVersion: boolean }> = [];

    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('-')) continue;

      const hasOp = /[=><~]/.test(trimmed);
      const match = trimmed.match(/^([a-zA-Z0-9_\-\.]+)/);
      if (match) {
        parsedLines.push({
          lineNum: i + 1,
          pkg: match[1],
          hasVersion: hasOp,
        });
      }
    }

    const pinnedCount = parsedLines.filter((l) => l.hasVersion).length;
    const unpinnedCount = parsedLines.filter((l) => !l.hasVersion).length;

    // Mixed pinning: some lines have version constraints while others are completely unpinned
    if (pinnedCount > 0 && unpinnedCount > 0) {
      for (const item of parsedLines) {
        if (!item.hasVersion) {
          findings.push({
            id: crypto.randomUUID(),
            project_id: projectId,
            scan_id: scanId,
            rule_id: 'dep_risky_version',
            title: `"${item.pkg}" may use an unpinned or risky version constraint`,
            summary: `Package "${item.pkg}" in ${reqFile.path} (line ${item.lineNum}) is unpinned while other dependencies are pinned.`,
            severity: 'low',
            confidence: 'hypothesis',
            verification: 'not_tested',
            evidence_json: JSON.stringify([
              {
                file: reqFile.path,
                line_start: item.lineNum,
                line_end: item.lineNum,
                token: item.pkg,
                specifier: item.pkg,
              },
            ]),
            node_ids_json: JSON.stringify(reqNode ? [reqNode.id] : []),
            likely_cause: 'mixed_pinning',
            not_confirmed: 'May be intended to always install latest release.',
          });
        }
      }
    }
  }

  return findings;
}
