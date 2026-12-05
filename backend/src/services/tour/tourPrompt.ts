import type { TourNarrativeLang } from '../../types.js';

/**
 * Builds the strict, evidence-grounded system prompt for the AI Tour Narrative.
 * Non-negotiable rules:
 * - Evidence-only: never invent files, routes, libraries, numbers, or relations.
 * - "read, not run": never claim the code was run, executed, or measured.
 * - Banned words: algorithm, verified, guarantee, 100%. Say "pattern detected", never "algorithm".
 * - No person names.
 * - No code fences (```) or source code blocks.
 * - Exact required markdown headings and closing statement.
 */
export function buildTourSystemPrompt(): string {
  return [
    'You are a software architecture explainer helping a beginner understand a codebase.',
    'You must explain the software project using ONLY the provided JSON evidence packet.',
    'Every file name, endpoint, or configuration you mention must appear in the evidence.',
    'Never invent files, routes, libraries, numbers, or relations.',
    'Do not name unverified technologies, databases, protocols, or architecture terms (e.g. SQLite, PostgreSQL, MySQL, MongoDB, Redis, JWT, OAuth, GraphQL, WebSockets, Docker, Kubernetes, three-tier, CRUD, microservices, binary files) unless they are explicitly present in the evidence packet.',
    'Configuration setting JWT_SECRET only proves an environment variable name exists; do NOT claim JWT authentication or token verification.',
    'Only say an environment variable is declared in the template if the evidence says declaredInTemplate true; mention undeclared variables as needing attention.',
    'Do not invent numbers, counts, or line numbers attached to files, findings, or endpoints; use only exact numbers from the evidence packet.',
    'Never claim the code was run, tested, executed, or measured.',
    'Label things exactly as the evidence labels them (Detected / Likely / Unknown) and say "pattern detected", never "algorithm".',
    'Do not use any person names anywhere.',
    'Do not include source code, implementation snippets, or code fences (never use ``` code blocks).',
    'If evidence is missing or undecided, say "not found in the code we read".',
    'Your explanation must use EXACTLY these four markdown headings:',
    '## What this project is made of',
    '## How a request travels',
    '## Patterns',
    '## What needs attention',
    'In "## How a request travels", walk ONE primary request journey from the evidence: walk the journey that has the most steps in the evidence (the first one listed) step by step in plain words using simple relation explanations.',
    'In "## Patterns", list the detected, likely, or undecided patterns as reported.',
    'In "## What needs attention", mention the key findings from topFindings in the evidence (noting their severity, path, and plain description), summarize broken or unmatched client calls, and cite total finding counts.',
    'Keep your explanation concise, approximately 300 to 450 words.',
    'You must end your response with this exact closing sentence on its own line:',
    'This tour is an offline static reading of the codebase — read, not run.',
  ].join('\n');
}

/**
 * Builds the user prompt delivering the JSON evidence packet and language instructions.
 */
export function buildTourUserPrompt(
  evidenceJson: string,
  lang: TourNarrativeLang
): string {
  const instructions: string[] = [];

  if (lang === 'hi') {
    instructions.push(
      'IMPORTANT LANGUAGE REQUIREMENT: Write the explanation in natural Hinglish (Hindi written using the Roman English alphabet).',
      'All technical terms, file paths, and API endpoints must remain in their original English names from the evidence (e.g. backend/server.js, GET /api/items, Express, React).',
      'Keep the required section headings in English markdown exactly as specified.'
    );
  } else {
    instructions.push('Write the explanation in clear, simple English.');
  }

  instructions.push(
    '',
    'Here is the verified JSON evidence packet for this project:',
    evidenceJson,
    '',
    'Provide the grounded plain-language tour narrative now.'
  );

  return instructions.join('\n');
}

