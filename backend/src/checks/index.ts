import type { CheckContext, CheckFinding } from './types.js';
import { checkCircularDependency } from './circular_dependency.js';
import { checkBrokenImport } from './broken_import.js';
import { checkIsolatedFile } from './isolated_file.js';
import { checkEnvUndeclared } from './env_undeclared.js';
import { checkApiUnmatchedCall } from './api_unmatched_call.js';
import { checkSecretPattern } from './secret_pattern.js';
import { checkApiResponseShape } from './contracts/api_response_shape.js';

// Hygiene checks
import { checkDepUnused } from './hygiene/dep_unused.js';
import { checkDepMissing } from './hygiene/dep_missing.js';
import { checkDepRiskyVersion } from './hygiene/dep_risky_version.js';
import { checkLockfileMissing } from './hygiene/lockfile_missing.js';
import { checkEnginesMissing } from './hygiene/engines_missing.js';
import { checkCiMissing } from './hygiene/ci_missing.js';
import { checkCiNoTests } from './hygiene/ci_no_tests.js';
import { checkCiSecretInline } from './hygiene/ci_secret_inline.js';
import { checkDockerLatest } from './hygiene/docker_latest.js';
import { checkTestScriptMissing } from './hygiene/test_script_missing.js';

export * from './types.js';
export {
  checkCircularDependency,
  checkBrokenImport,
  checkIsolatedFile,
  checkEnvUndeclared,
  checkApiUnmatchedCall,
  checkApiResponseShape,
  checkSecretPattern,
  checkDepUnused,
  checkDepMissing,
  checkDepRiskyVersion,
  checkLockfileMissing,
  checkEnginesMissing,
  checkCiMissing,
  checkCiNoTests,
  checkCiSecretInline,
  checkDockerLatest,
  checkTestScriptMissing,
};

export interface RunChecksResult {
  findings: CheckFinding[];
  notesSummary: string;
}

const CORE_CHECKS: Array<{ name: string; fn: (context: CheckContext) => CheckFinding[] }> = [
  { name: 'circular_dependency', fn: checkCircularDependency },
  { name: 'broken_import', fn: checkBrokenImport },
  { name: 'isolated_file', fn: checkIsolatedFile },
  { name: 'env_undeclared', fn: checkEnvUndeclared },
  { name: 'api_unmatched_call', fn: checkApiUnmatchedCall },
  { name: 'secret_pattern', fn: checkSecretPattern },
];

export const HYGIENE_RULE_IDS = new Set([
  'dep_unused',
  'dep_missing',
  'dep_risky_version',
  'lockfile_missing',
  'engines_missing',
  'ci_missing',
  'ci_no_tests',
  'ci_secret_inline',
  'docker_latest',
  'test_script_missing',
]);

export function isHygieneRule(ruleId: string): boolean {
  return HYGIENE_RULE_IDS.has(ruleId);
}

export const HYGIENE_CHECKS: Array<{ name: string; fn: (context: CheckContext) => CheckFinding[] }> = [
  { name: 'dep_unused', fn: checkDepUnused },
  { name: 'dep_missing', fn: checkDepMissing },
  { name: 'dep_risky_version', fn: checkDepRiskyVersion },
  { name: 'lockfile_missing', fn: checkLockfileMissing },
  { name: 'engines_missing', fn: checkEnginesMissing },
  { name: 'ci_missing', fn: checkCiMissing },
  { name: 'ci_no_tests', fn: checkCiNoTests },
  { name: 'ci_secret_inline', fn: checkCiSecretInline },
  { name: 'docker_latest', fn: checkDockerLatest },
  { name: 'test_script_missing', fn: checkTestScriptMissing },
];

const MAX_FINDINGS_PER_RULE = 100;

export function runAllChecks(context: CheckContext): RunChecksResult {
  const allFindings: CheckFinding[] = [];
  const checkErrors: string[] = [];
  const cappedNotes: string[] = [];

  const checksToRun = [...CORE_CHECKS];
  if (process.env.HYGIENE_CHECKS !== 'false') {
    checksToRun.push(...HYGIENE_CHECKS);
  }
  if (process.env.RESPONSE_SHAPE_CHECK !== 'false') {
    checksToRun.push({ name: 'api_response_shape', fn: checkApiResponseShape });
  }

  for (const { name, fn } of checksToRun) {
    try {
      const results = fn(context);
      if (results.length > MAX_FINDINGS_PER_RULE) {
        const kept = results.slice(0, MAX_FINDINGS_PER_RULE);
        const overflow = results.length - MAX_FINDINGS_PER_RULE;
        allFindings.push(...kept);
        cappedNotes.push(`${name}: ${overflow} more not shown`);
      } else {
        allFindings.push(...results);
      }
    } catch (err: unknown) {
      checkErrors.push(`check ${name} failed`);
    }
  }

  // Count findings by severity
  const severityCounts: Record<string, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    unknown: 0,
  };

  for (const f of allFindings) {
    severityCounts[f.severity] = (severityCounts[f.severity] || 0) + 1;
  }

  const parts: string[] = [];
  if (severityCounts.critical > 0) parts.push(`${severityCounts.critical} critical`);
  if (severityCounts.high > 0) parts.push(`${severityCounts.high} high`);
  if (severityCounts.medium > 0) parts.push(`${severityCounts.medium} medium`);
  if (severityCounts.low > 0) parts.push(`${severityCounts.low} low`);
  if (severityCounts.unknown > 0) parts.push(`${severityCounts.unknown} unknown`);

  let notesSummary = `Findings: ${parts.length > 0 ? parts.join(', ') : '0 found'}.`;

  if (checkErrors.length > 0) {
    notesSummary += ` Warnings: ${checkErrors.join(', ')}.`;
  }

  if (cappedNotes.length > 0) {
    notesSummary += ` Caps: ${cappedNotes.join(', ')}.`;
  }

  return {
    findings: allFindings,
    notesSummary,
  };
}
