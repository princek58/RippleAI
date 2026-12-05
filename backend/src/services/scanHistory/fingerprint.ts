import crypto from 'node:crypto';
import path from 'node:path';
import type { FindingLike, FingerprintResult } from './types.js';

/**
 * Normalises a file path for consistent fingerprint hashing:
 * - Converts backslashes to posix forward slashes
 * - Strips leading './'
 * - Trims whitespace
 * - Converts to lower case
 */
export function normalisePath(p?: string | null): string {
  if (!p) return '';
  return p.trim().replace(/\\/g, '/').replace(/^\.\//, '').trim().toLowerCase();
}

/**
 * Safely parses evidence_json into an array of evidence items.
 */
function parseEvidence(finding: FindingLike): any[] {
  if (finding.evidence) {
    return Array.isArray(finding.evidence) ? finding.evidence : [finding.evidence];
  }
  if (!finding.evidence_json) {
    return [];
  }
  try {
    const parsed = JSON.parse(finding.evidence_json);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [];
  }
}

/**
 * Pure function: Computes a content-addressed fingerprint for a finding.
 * 
 * Formula: sha256(`${rule_id}:${normalisedPath}:${discriminant}`)
 * 
 * Line numbers are strictly omitted so that formatting changes, blank lines,
 * and code shifts do not alter the finding's identity across scans.
 */
export function computeFindingFingerprint(finding: FindingLike): FingerprintResult {
  const ruleId = (finding.rule_id || '').trim().toLowerCase();
  const evList = parseEvidence(finding);
  const firstEv = evList[0] || {};

  let filePath = normalisePath(firstEv.file || finding.file_path || '');
  let discriminant = '';

  switch (ruleId) {
    case 'broken_import': {
      // Discriminant: relative import specifier (e.g. "../services/feeService")
      if (firstEv.specifier) {
        discriminant = String(firstEv.specifier).trim().toLowerCase();
      } else {
        const specMatch = finding.title.match(/\"([^\"]+)\"/);
        discriminant = specMatch ? specMatch[1].trim().toLowerCase() : '';
      }
      break;
    }

    case 'api_unmatched_call': {
      // Discriminant: METHOD:URL (e.g. "GET:/api/notice/list")
      if (firstEv.method && (firstEv.url || firstEv.specifier)) {
        discriminant = `${firstEv.method}:${firstEv.url || firstEv.specifier}`.trim().toLowerCase();
      } else {
        const mMatch = finding.title.match(/\"([A-Z]+)\s+([^\"]+)\"/);
        discriminant = mMatch ? `${mMatch[1]}:${mMatch[2]}`.trim().toLowerCase() : '';
      }
      break;
    }

    case 'api_response_shape': {
      // Discriminant: ROUTE:KEY (e.g. "/api/users:role")
      const route = firstEv.backendRoute || '';
      const key = firstEv.accessedKey || '';
      if (route && key) {
        discriminant = `${route}:${key}`.trim().toLowerCase();
      } else {
        const titleMatch = finding.title.match(/Frontend reads '([^']+)'/i);
        const k = titleMatch ? titleMatch[1] : '';
        discriminant = `${route || 'unknown'}:${k}`.trim().toLowerCase();
      }
      break;
    }

    case 'circular_dependency': {
      // Discriminant: sorted file paths involved in cycle joined by "->"
      const cycleFiles = evList
        .map((e) => normalisePath(e?.file || ''))
        .filter(Boolean)
        .sort();

      if (cycleFiles.length > 0) {
        discriminant = cycleFiles.join('->');
        filePath = cycleFiles[0]; // Anchor path to lexicographically first member
      } else {
        // Fallback: extract labels from title "Circular dependency between X and Y"
        const betweenMatch = finding.title.match(/between\s+(.+)$/i);
        discriminant = betweenMatch ? betweenMatch[1].trim().toLowerCase() : finding.title.trim().toLowerCase();
      }
      break;
    }

    case 'env_undeclared': {
      // Discriminant: env variable name, or "_no_env_example_" if template missing
      if (firstEv.envVar) {
        discriminant = String(firstEv.envVar).trim().toLowerCase();
      } else {
        const envMatch = finding.title.match(/\"([^\"]+)\"/);
        if (envMatch) {
          discriminant = envMatch[1].trim().toLowerCase();
        } else if (finding.title.includes('without .env.example') || finding.summary?.includes('.env.example')) {
          discriminant = '_no_env_example_';
        } else {
          discriminant = finding.title.trim().toLowerCase();
        }
      }
      break;
    }

    case 'isolated_file': {
      // Discriminant: "_isolated_" (file path already forms the unique coordinate)
      discriminant = '_isolated_';
      break;
    }

    case 'secret_pattern': {
      // Discriminant: credential pattern name (e.g. "generic_api_key", "jwt_token")
      if (firstEv.pattern) {
        discriminant = String(firstEv.pattern).trim().toLowerCase();
      } else {
        const pMatch = finding.title.match(/Potential\s+(.+?)\s+in/i);
        discriminant = pMatch ? pMatch[1].replace(/\s+/g, '_').trim().toLowerCase() : 'secret';
      }
      break;
    }

    case 'dep_unused':
    case 'dep_missing':
    case 'dep_risky_version': {
      // Discriminant: package/module token name (e.g. "lodash", "flask")
      discriminant = (firstEv.token || firstEv.specifier || '').trim().toLowerCase();
      if (!discriminant) {
        const match = finding.title.match(/\"([^\"]+)\"/);
        discriminant = match ? match[1].trim().toLowerCase() : finding.title.trim().toLowerCase();
      }
      break;
    }

    case 'lockfile_missing': {
      discriminant = 'lockfile';
      break;
    }

    case 'engines_missing': {
      discriminant = 'engines';
      break;
    }

    case 'ci_missing': {
      discriminant = 'ci';
      break;
    }

    case 'ci_no_tests': {
      discriminant = (firstEv.token || (filePath ? path.posix.basename(filePath) : '') || 'ci_no_tests').trim().toLowerCase();
      break;
    }

    case 'ci_secret_inline': {
      discriminant = (firstEv.token || firstEv.pattern || 'inline_secret').trim().toLowerCase();
      break;
    }

    case 'docker_latest': {
      discriminant = (firstEv.token || firstEv.specifier || '').trim().toLowerCase();
      if (!discriminant) {
        const match = finding.title.match(/\"([^\"]+)\"/);
        discriminant = match ? match[1].trim().toLowerCase() : 'docker_latest';
      }
      break;
    }

    case 'test_script_missing': {
      discriminant = 'test';
      break;
    }

    default: {
      // Unknown rule fallback: hash of title text
      const rawFallback = (firstEv.symbol || firstEv.specifier || finding.title || ruleId).trim().toLowerCase();
      discriminant = crypto.createHash('sha256').update(rawFallback).digest('hex').slice(0, 16);
      break;
    }
  }

  const payload = `${ruleId}:${filePath}:${discriminant}`;
  const fingerprint = crypto.createHash('sha256').update(payload).digest('hex');

  return {
    fingerprint,
    discriminantUsed: discriminant,
    normalisedPath: filePath,
  };
}
