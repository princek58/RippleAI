import { getAllCheckRuleNames, REGISTERED_RULES, type RegisteredRuleInfo } from '../../checks/index.js';
import { REGISTERED_FEATURE_FLAGS, type FeatureFlagDescriptor } from '../../config.js';
import {
  PRODUCT_KNOWLEDGE_ENTRIES,
  SUPPORTED_LANGUAGES,
  matchProductKnowledge,
  formatProductKnowledgeAnswer,
  getProductKnowledgeFallback,
  type ProductKnowledgeEntry,
} from './knowledgeEntries.js';

export * from './knowledgeEntries.js';

export const CORE_ROUTE_GROUPS = [
  'GET /api/health',
  'GET/POST /api/auth/* (config, signup, login, logout, me, password, email verification)',
  'GET/POST/DELETE /api/projects, /api/projects/github, /api/projects/:id/scan, /summary, /graph, /impact, /module-impact, /scans, /errors/analyze, /tour, /docs, /tests, /fixes, /reports, /ai/chat',
  'GET /api/ai/status, GET/PUT /api/projects/:id/ai-settings',
];

export interface ComputedProductKnowledge {
  supportedLanguages: readonly string[];
  rules: RegisteredRuleInfo[];
  featureFlags: FeatureFlagDescriptor[];
  routeGroups: string[];
  entries: ProductKnowledgeEntry[];
}

/**
 * Computes live product knowledge grounded directly in the backend rule registry,
 * config feature flags, route inventory, and canonical feature/non-goal entries.
 */
export function getComputedProductKnowledge(): ComputedProductKnowledge {
  return {
    supportedLanguages: SUPPORTED_LANGUAGES,
    rules: [...REGISTERED_RULES],
    featureFlags: [...REGISTERED_FEATURE_FLAGS],
    routeGroups: [...CORE_ROUTE_GROUPS],
    entries: [...PRODUCT_KNOWLEDGE_ENTRIES],
  };
}

/**
 * Throws if any registered check rule ID or feature flag lacks an entry in PRODUCT_KNOWLEDGE_ENTRIES.
 */
export function assertKnowledgeCompleteness(): {
  rulesChecked: number;
  flagsChecked: number;
  entryCount: number;
} {
  const coveredRules = new Set<string>();
  const coveredFlags = new Set<string>();

  for (const entry of PRODUCT_KNOWLEDGE_ENTRIES) {
    for (const r of entry.coversRules || []) coveredRules.add(r);
    for (const f of entry.coversFlags || []) coveredFlags.add(f);
  }

  const allRuleNames = getAllCheckRuleNames();
  const missingRegistry = allRuleNames.filter((r) => !REGISTERED_RULES.some((m) => m.id === r));
  if (missingRegistry.length > 0) {
    throw new Error(`Rule metadata missing from REGISTERED_RULES: ${missingRegistry.join(', ')}`);
  }

  const missingRules = allRuleNames.filter((r) => !coveredRules.has(r));
  if (missingRules.length > 0) {
    throw new Error(`Product knowledge missing rule coverage for: ${missingRules.join(', ')}`);
  }

  const missingFlags = REGISTERED_FEATURE_FLAGS.map((f) => f.name).filter(
    (name) => !coveredFlags.has(name)
  );
  if (missingFlags.length > 0) {
    throw new Error(`Product knowledge missing flag coverage for: ${missingFlags.join(', ')}`);
  }

  return {
    rulesChecked: allRuleNames.length,
    flagsChecked: REGISTERED_FEATURE_FLAGS.length,
    entryCount: PRODUCT_KNOWLEDGE_ENTRIES.length,
  };
}

export function answerProductQuestion(question: string, lang: 'en' | 'hi' = 'en'): string {
  const matched = matchProductKnowledge(question);
  if (!matched) {
    return getProductKnowledgeFallback(lang);
  }
  return formatProductKnowledgeAnswer(matched, lang);
}

/**
 * Builds a concise token-capped product knowledge reference block for AI chat prompts.
 */
export function formatCompactProductKnowledge(maxChars = 1400): string {
  const kb = getComputedProductKnowledge();
  const lines: string[] = [
    'Ripple AI Product Reference (facts only):',
    `- Languages (static scan): ${kb.supportedLanguages.join(', ')}.`,
    `- Rules (${kb.rules.length}): ${kb.rules.map((r) => `${r.id}(${r.severity}/${r.confidence})`).join(', ')}.`,
    '- Screens: /app/projects (ZIP<=50MB/public GitHub), /app/overview (summary & README/API/ENV docs), /app/graph (L1-L3, file+module impact), /app/investigations (findings, Scan History, Error Trace mapper), /app/fixes (diff previews), /app/tests (not_run catalog), /app/reports (.md export), /app/tour (EN/HI walkthrough), /app/account.',
    '- Feature flags: ACCOUNTS_ENFORCED(false), EMAIL_REQUIRED_AT_SIGNUP(true), QUOTAS_ENABLED(false; 5 projects, 20 AI/hr), PYTHON_ANALYSIS(true), MODULE_RULE_GENERIC(true), HYGIENE_CHECKS(true), RESPONSE_SHAPE_CHECK(true), DOCS_GEN(true), LITESTREAM_ENABLED(false).',
    '- NOT supported: private repositories or OAuth, running uploaded code/tests, automatic code patching/PRs, local LLMs/Ollama.',
  ];

  const text = lines.join('\n');
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(0, maxChars - 3))}...`;
}
