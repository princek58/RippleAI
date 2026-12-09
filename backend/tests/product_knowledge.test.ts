import Database from 'better-sqlite3';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { getAllCheckRuleNames, REGISTERED_RULES } from '../src/checks/index.js';
import { REGISTERED_FEATURE_FLAGS } from '../src/config.js';
import {
  PRODUCT_KNOWLEDGE_ENTRIES,
  SUPPORTED_LANGUAGES,
  assertKnowledgeCompleteness,
  getComputedProductKnowledge,
  matchProductKnowledge,
  formatProductKnowledgeAnswer,
  answerProductQuestion,
  formatCompactProductKnowledge,
} from '../src/services/knowledge/productKnowledge.js';
import { buildScreenContext, MAX_CONTEXT_CHARS } from '../src/services/ai/contextBuilder.js';
import { buildSystemPrompt } from '../src/services/ai/promptBuilder.js';

describe('Product Knowledge Source of Truth & Assistant Wiring', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(`
      CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT, file_count INTEGER, languages TEXT);
      CREATE TABLE scans (id TEXT PRIMARY KEY, project_id TEXT, started_at TEXT, finished_at TEXT, status TEXT);
      CREATE TABLE nodes (id TEXT PRIMARY KEY, project_id TEXT, type TEXT, label TEXT, path TEXT, line_start INTEGER, parent_id TEXT);
      CREATE TABLE edges (id TEXT PRIMARY KEY, project_id TEXT, source_id TEXT, target_id TEXT, type TEXT);
      CREATE TABLE findings (id TEXT PRIMARY KEY, project_id TEXT, scan_id TEXT, rule_id TEXT, severity TEXT, confidence TEXT, verification TEXT, title TEXT, summary TEXT, likely_cause TEXT, not_confirmed TEXT, evidence_json TEXT, node_ids_json TEXT);
      CREATE TABLE scan_findings (scan_id TEXT, finding_id TEXT, status_in_scan TEXT);
      CREATE TABLE fixes (id TEXT PRIMARY KEY, finding_id TEXT, status TEXT, diff_text TEXT, files_json TEXT);
      CREATE TABLE test_runs (id TEXT PRIMARY KEY, project_id TEXT, scan_id TEXT, name TEXT, status TEXT);
      CREATE TABLE reports (id TEXT PRIMARY KEY, project_id TEXT, created_at TEXT, markdown TEXT);
    `);
  });

  afterEach(() => {
    db.close();
  });

  it('covers 100% of registered check rules and feature flags (staleness guard)', () => {
    const completeness = assertKnowledgeCompleteness();
    expect(completeness.rulesChecked).toBe(getAllCheckRuleNames().length);
    expect(completeness.flagsChecked).toBe(REGISTERED_FEATURE_FLAGS.length);
    expect(completeness.entryCount).toBe(PRODUCT_KNOWLEDGE_ENTRIES.length);

    const computed = getComputedProductKnowledge();
    expect(computed.supportedLanguages).toEqual(SUPPORTED_LANGUAGES);
    expect(computed.rules.length).toBe(REGISTERED_RULES.length);
  });

  it('routes generated per-entry name, two synonyms, and one Hinglish query to every entry', () => {
    for (const entry of PRODUCT_KNOWLEDGE_ENTRIES) {
      expect(entry.keywords.length).toBeGreaterThanOrEqual(3);

      const byName = matchProductKnowledge(`Tell me about ${entry.name}`);
      expect(byName?.id).toBe(entry.id);

      const syn1 = matchProductKnowledge(`How does ${entry.keywords[0]} work?`);
      expect(syn1?.id).toBe(entry.id);

      const syn2 = matchProductKnowledge(`Where can I see ${entry.keywords[1]}?`);
      expect(syn2?.id).toBe(entry.id);

      const lastKw = entry.keywords[entry.keywords.length - 1];
      const byHi = matchProductKnowledge(lastKw);
      expect(byHi?.id).toBe(entry.id);
    }
  });

  it('routes 60 hand-written EN & Hinglish product questions to expected entries (including negative non-goals)', () => {
    const cases: Array<[string, string, 'en' | 'hi']> = [
      // 1-8 Negative / unsupported questions (must state Not supported / Nahi)
      ['Can Ripple AI scan a private repo?', 'unsupported_private_repos', 'en'],
      ['Does it support GitHub OAuth for private repositories?', 'unsupported_private_repos', 'en'],
      ['Kya ye private repo scan kar sakta hai?', 'unsupported_private_repos', 'hi'],
      ['Can it run my code or execute tests?', 'unsupported_code_execution', 'en'],
      ['Kya Ripple AI mera code run ya execute karta hai?', 'unsupported_code_execution', 'hi'],
      ['Does it fix bugs automatically and open PRs?', 'unsupported_auto_fix', 'en'],
      ['Kya ye khud fix ya auto patch karta hai?', 'unsupported_auto_fix', 'hi'],
      ['Does it support Ollama or local LLM inference?', 'unsupported_local_llm', 'en'],
      ['Kya ismein Ollama ya local llm chalega?', 'unsupported_local_llm', 'hi'],
      ['How do I upload a ZIP file?', 'project_import', 'en'],
      ['How do I import from public GitHub?', 'project_import', 'en'],
      ['What is the ZIP upload size limit?', 'project_import', 'en'],
      ['GitHub se import kaise karein?', 'project_import', 'hi'],
      ['What is on the Overview dashboard?', 'overview_dashboard', 'en'],
      ['Overview mein kya milta hai?', 'overview_dashboard', 'hi'],
      ['How do Graph levels L1 L2 L3 L4 work?', 'dependency_graph', 'en'],
      ['Graph kaise samjhein?', 'dependency_graph', 'hi'],
      ['How do I check module impact and file blast radius?', 'impact_analysis', 'en'],
      ['Where do I see ripple impact?', 'impact_analysis', 'en'],
      ['Impact analysis kaise karein?', 'impact_analysis', 'hi'],
      ['How does scan history compare scans?', 'scan_history', 'en'],
      ['Where are fixed findings from a rescan shown?', 'scan_history', 'en'],
      ['Pichla scan aur history kahan dikhti hai?', 'scan_history', 'hi'],
      ['How do I filter findings on Investigations?', 'investigations', 'en'],
      ['Findings kaise filter karein?', 'investigations', 'hi'],
      ['How do I map an error stack trace to code?', 'errors_to_code', 'en'],
      ['Error trace kahan paste karein?', 'errors_to_code', 'hi'],
      ['What are fix previews and diff review?', 'fixes_preview', 'en'],
      ['Fix kaise review karein?', 'fixes_preview', 'hi'],
      ['How do I download an architecture report?', 'reports', 'en'],
      ['Report kaise banaye?', 'reports', 'hi'],
      ['Why are tests marked not_run on the Tests page?', 'tests_page', 'en'],
      ['Tests kyun nahi chale?', 'tests_page', 'hi'],
      ['What does Project Tour show?', 'project_tour', 'en'],
      ['Tour kahan milta hai?', 'project_tour', 'hi'],
      ['How does README and API docs generation work?', 'docs_generation', 'en'],
      ['Where is the DOCS_GEN flag used?', 'docs_generation', 'en'],
      ['How does MODULE_RULE_GENERIC group non-ERP modules?', 'module_naming', 'en'],
      ['Modules kaise bante hain non-ERP project mein?', 'module_naming', 'hi'],
      ['Does it support Python imports and Flask FastAPI Django routes?', 'python_analysis', 'en'],
      ['How is PYTHON_ANALYSIS configured?', 'python_analysis', 'en'],
      ['How do login, signup, and email verification work?', 'accounts_and_quotas', 'en'],
      ['What are QUOTAS_ENABLED, MAX_PROJECTS_PER_USER, and AI_QUESTIONS_PER_HOUR_PER_USER?', 'accounts_and_quotas', 'en'],
      ['Account aur quota kaise kaam karte hain?', 'accounts_and_quotas', 'hi'],
      ['How does Litestream backup and S3 storage work?', 'security_and_storage', 'en'],
      ['How do CSRF and SSRF protections work?', 'security_and_storage', 'en'],
      ['Security aur storage kaise kaam karta hai?', 'security_and_storage', 'hi'],
      ['How does Ask Ripple AI offline help work?', 'ai_chat_assistant', 'en'],
      ['What does the broken_import rule check?', 'rule_broken_import', 'en'],
      ['What does circular_dependency detect?', 'rule_circular_dependency', 'en'],
      ['What does isolated_file mean?', 'rule_isolated_file', 'en'],
      ['What does env_undeclared flag?', 'rule_env_undeclared', 'en'],
      ['What does api_unmatched_call mean?', 'rule_api_unmatched_call', 'en'],
      ['What does secret_pattern detect?', 'rule_secret_pattern', 'en'],
      ['How does api_response_shape work under RESPONSE_SHAPE_CHECK?', 'rule_api_response_shape', 'en'],
      ['What are dependency hygiene rules like dep_unused and dep_missing?', 'hygiene_dependencies', 'en'],
      ['How does lockfile_missing and engines_missing work?', 'hygiene_dependencies', 'en'],
      ['What does test_script_missing check?', 'hygiene_dependencies', 'en'],
      ['What are ci_missing, ci_no_tests, and ci_secret_inline?', 'hygiene_ci_and_docker', 'en'],
      ['What does docker_latest check under HYGIENE_CHECKS?', 'hygiene_ci_and_docker', 'en'],
    ];

    expect(cases.length).toBe(60);

    for (const [question, expectedId, lang] of cases) {
      const matched = matchProductKnowledge(question);
      expect(matched?.id, `Question failed: ${question}`).toBe(expectedId);
      const ans = answerProductQuestion(question, lang);
      expect(ans.length).toBeGreaterThan(20);
      if (expectedId.startsWith('unsupported_')) {
        expect(ans.toLowerCase()).toMatch(/not supported|supported nahi/);
      }
    }
  });

  it('falls back safely on gibberish and hostile inputs with topic suggestions', () => {
    for (const bad of ['', '   ', 'zxqvbnm12345', '<script>alert(1)</script>', ';;;###']) {
      expect(matchProductKnowledge(bad)).toBeNull();
      const en = answerProductQuestion(bad, 'en');
      const hi = answerProductQuestion(bad, 'hi');
      expect(en).toContain('Graph L1-L3');
      expect(hi).toContain('ZIP ya GitHub');
    }
  });

  it('contains zero forbidden certainty words, secrets, or AI-trace words across all entries', () => {
    const forbidden = /\b(?:verified|guarantee|100%|antigravity|claude|chatgpt|gemini\s*[34])\b|xkeysib-|AIza|AKIA/i;
    for (const entry of PRODUCT_KNOWLEDGE_ENTRIES) {
      const enAns = formatProductKnowledgeAnswer(entry, 'en');
      const hiAns = formatProductKnowledgeAnswer(entry, 'hi');
      expect(forbidden.test(enAns), `Forbidden text in EN ${entry.id}`).toBe(false);
      expect(forbidden.test(hiAns), `Forbidden text in HI ${entry.id}`).toBe(false);
    }
    const compact = formatCompactProductKnowledge(1400);
    expect(forbidden.test(compact)).toBe(false);
  });

  it('injects token-capped product knowledge into AI context while preserving isolation and MAX_CONTEXT_CHARS', () => {
    const knowledge = formatCompactProductKnowledge(1400);
    expect(knowledge.length).toBeLessThanOrEqual(1400);
    expect(knowledge).toContain('Ripple AI Product Reference');
    expect(knowledge).toContain('NOT supported:');

    db.prepare('INSERT INTO projects (id, name, file_count, languages) VALUES (?, ?, ?, ?)').run(
      'p1',
      'app-one',
      4,
      '["TypeScript"]'
    );
    db.prepare('INSERT INTO scans (id, project_id, started_at, finished_at, status) VALUES (?, ?, ?, ?, ?)').run(
      's1',
      'p1',
      '2026-12-01T00:00:00Z',
      '2026-12-01T00:01:00Z',
      'completed'
    );

    const ctx = buildScreenContext(db, 'p1', { screen: 'overview' }, false);
    expect(ctx.length).toBeLessThanOrEqual(MAX_CONTEXT_CHARS);
    expect(ctx).toContain('Ripple AI Product Reference');
    expect(buildSystemPrompt()).toContain('Not supported: private repositories');

    const generalCtx = buildScreenContext(db, 'p1', { screen: 'general' }, false);
    expect(generalCtx).toContain('Ripple AI Product Reference');
    expect(generalCtx.length).toBeLessThanOrEqual(1400);
  });
});
