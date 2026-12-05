import type { TourEvidencePacket } from './tourEvidence.js';

export interface TourValidationResult {
  valid: boolean;
  reason?: string;
  warning?: string;
}

export const UNSUPPORTED_TECH_TERMS = [
  'sqlite',
  'postgres',
  'postgresql',
  'mysql',
  'mariadb',
  'mongodb',
  'mongo',
  'mongoose',
  'sequelize',
  'prisma',
  'typeorm',
  'redis',
  'memcached',
  'jwt',
  'oauth',
  'oauth2',
  'graphql',
  'websocket',
  'websockets',
  'socket.io',
  'docker',
  'dockerfile',
  'kubernetes',
  'k8s',
  'three-tier',
  '3-tier',
  'crud',
  'microservice',
  'microservices',
  'authentication',
  'authorization',
  'binary',
  'binaries',
  'typescript compiler',
  'webpack',
  'babel',
  'rollup',
  'vite',
  'tailwind',
  'tailwindcss',
  'in-memory',
  'in-memory store',
  'in-memory data',
  'static asset',
  'static assets',
  'static asset serving',
  'static serving',
  'centralized database',
  'environment variable abstraction',
  'shared module organization',
  'sass',
  'scss',
  'less',
  'kafka',
  'rabbitmq',
  'grpc',
  'restful',
  'serverless',
  'aws',
  'azure',
  'gcp',
  'lambda',
  'dynamodb',
  'cassandra',
  'elasticsearch',
  'neo4j',
];

const BANNED_WORDS = [
  /\balgorithm\b/i,
  /\bverified\b/i,
  /\bguarantee\b/i,
  /100%/i,
];

const EXECUTION_CLAIMS = [
  /\bwe ran\b/i,
  /\bi ran\b/i,
  /\bexecuted\b/i,
  /\bruntime execution\b/i,
  /\blatency\b/i,
  /\bresponse time\b/i,
  /\bmilliseconds\b/i,
  /\bbenchmark\b/i,
  /\bmeasured\b/i,
];

const REQUIRED_HEADINGS = [
  /##\s*What this project is made of/i,
  /##\s*How a request travels/i,
  /##\s*Patterns/i,
  /##\s*What needs attention/i,
];

const SECRET_VALUE_PATTERNS = [
  /AIza[0-9A-Za-z-_]{30,}/,
  /sk-[a-zA-Z0-9_-]{20,}/,
  /gsk_[a-zA-Z0-9_-]{20,}/,
  /Bearer\s+[a-zA-Z0-9_-]{20,}/i,
  /(postgres|mysql|mongodb|redis):\/\/[^\s]+/,
  /[A-Z0-9_]{3,}=["']?[a-zA-Z0-9_./\-]{8,}["']?/,
];

export const ACRONYM_ALLOW_LIST = new Set([
  'HTTP',
  'HTTPS',
  'API',
  'REST',
  'JSON',
  'URL',
  'URI',
  'CSS',
  'HTML',
  'JS',
  'TS',
  'TSX',
  'JSX',
  'SQL',
  'CORS',
  'PORT',
  'ID',
  'UI',
  'DOM',
]);

const MAX_WORD_COUNT = 600;
const MAX_CHAR_COUNT = 4000;

/**
 * Token Grounding Rules:
 * | Class    | Syntax / Criteria                              | Validation Check                     | Examples / Behavior |
 * |----------|------------------------------------------------|--------------------------------------|---------------------|
 * | ACRONYM  | Exact match in ACRONYM_ALLOW_LIST              | Allowed unconditionally              | PORT, HTTP, API, JSON, CORS, URL, DOM |
 * | ENV      | ALL_CAPS_WITH_UNDERSCORE or in packet.envVars  | Must be in packet.envVariables/paths | DB_URL accepted; MAX_RETRY_COUNT rejected ("unsupported environment variable MAX_RETRY_COUNT") |
 * | ENDPOINT | Method + /path, or /api/... or leading /       | Must be in allowedPaths              | GET /api/items accepted; /api/fake rejected |
 * | FILE     | Has path separator (/ or \) or known extension | Must be in allowedPaths              | backend/server.js accepted; fake.js rejected |
 */
export function validateTourNarrative(
  text: string,
  allowedPaths: Set<string>,
  evidencePacket?: TourEvidencePacket
): TourValidationResult {
  if (!text || typeof text !== 'string') {
    return { valid: false, reason: 'Empty narrative text' };
  }

  // 1. Length cap checks: word count checked first, then character count
  const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
  if (wordCount > MAX_WORD_COUNT) {
    return { valid: false, reason: `Narrative exceeds max word count (${wordCount} > ${MAX_WORD_COUNT})` };
  }

  if (text.length > MAX_CHAR_COUNT) {
    return { valid: false, reason: `Narrative exceeds max character limit (${text.length} > ${MAX_CHAR_COUNT})` };
  }

  // 2. Code fences check (```)
  if (text.includes('```')) {
    return { valid: false, reason: 'Contains forbidden code fence (```)' };
  }

  // 3. Banned words check
  for (const bw of BANNED_WORDS) {
    if (bw.test(text)) {
      return { valid: false, reason: `Contains forbidden word: ${bw.source}` };
    }
  }

  // 4. Execution / measurement claims check
  for (const ec of EXECUTION_CLAIMS) {
    if (ec.test(text)) {
      return { valid: false, reason: `Contains unauthorized runtime execution claim: ${ec.source}` };
    }
  }

  // 5. Secret / env value patterns check
  for (const sp of SECRET_VALUE_PATTERNS) {
    if (sp.test(text)) {
      return { valid: false, reason: 'Contains potential secret value or environment credential' };
    }
  }

  // 6. Required headings check
  for (const rh of REQUIRED_HEADINGS) {
    if (!rh.test(text)) {
      return { valid: false, reason: `Missing required markdown heading: ${rh.source}` };
    }
  }

  // 7. Closing statement check
  if (!/read,\s*not\s*run/i.test(text)) {
    return { valid: false, reason: 'Missing required closing statement: "read, not run"' };
  }

  // Helper to determine if an env var is authorized
  const isAuthorizedEnv = (name: string): boolean => {
    if (evidencePacket?.envVariables?.some((v) => v.name === name)) {
      return true;
    }
    if (allowedPaths.has(name) || allowedPaths.has(`env:${name}`)) {
      return true;
    }
    return false;
  };

  // 8. Grounding check: verify that all cited file-like and endpoint tokens exist in allowedPaths
  // Matches: `foo/bar.js`, `foo.tsx`, `GET /api/foo`, `/api/bar`
  const tokenRegex = /`([^`\n]+)`/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    const rawToken = match[1].trim();

    // ACRONYM check: unconditionally allowed
    if (ACRONYM_ALLOW_LIST.has(rawToken.toUpperCase())) {
      continue;
    }

    // ENV check: ALL_CAPS_WITH_UNDERSCORE or uppercase env name in packet
    const isAllCapsWithUnderscore = /^[A-Z0-9_]{3,}$/.test(rawToken);
    const isInPacketEnv = evidencePacket?.envVariables?.some((v) => v.name === rawToken);

    if (isAllCapsWithUnderscore || isInPacketEnv) {
      if (!isAuthorizedEnv(rawToken)) {
        return {
          valid: false,
          reason: `unsupported environment variable ${rawToken}`,
        };
      }
      continue;
    }

    // Check if rawToken looks like a file path, config name, or endpoint
    const isFileLike =
      /\.[a-zA-Z0-9]+$/i.test(rawToken) ||
      rawToken.startsWith('.env') ||
      rawToken.includes('/');

    const isEndpointLike =
      /^(GET|POST|PUT|PATCH|DELETE)\s+\//i.test(rawToken) ||
      rawToken.startsWith('/api/') ||
      rawToken.startsWith('/');

    if (isFileLike || isEndpointLike) {
      const cleanToken = rawToken.replace(/\\/g, '/');
      const isAllowed =
        allowedPaths.has(cleanToken) ||
        (cleanToken.startsWith('app.use(') &&
          Array.from(allowedPaths).some((ap) => ap.startsWith('/api') && cleanToken.includes(ap))) ||
        Array.from(allowedPaths).some(
          (ap) =>
            ap === cleanToken ||
            ap.endsWith(`/${cleanToken}`) ||
            (cleanToken.includes(' ') && ap.endsWith(cleanToken.split(' ')[1])) ||
            (cleanToken.endsWith('/') && ap.startsWith(cleanToken))
        );

      if (!isAllowed) {
        return {
          valid: false,
          reason: `Referenced path or endpoint '${rawToken}' is not present in verified evidence packet`,
        };
      }
    }
  }

  // Check bare ALL_CAPS_WITH_UNDERSCORE env tokens in prose outside backticks
  const bareEnvRegex = /\b([A-Z0-9]+_[A-Z0-9_]+)\b/g;
  while ((match = bareEnvRegex.exec(text)) !== null) {
    const rawEnv = match[1];
    if (ACRONYM_ALLOW_LIST.has(rawEnv.toUpperCase())) {
      continue;
    }
    if (!isAuthorizedEnv(rawEnv)) {
      return {
        valid: false,
        reason: `unsupported environment variable ${rawEnv}`,
      };
    }
  }

  // Check bare path patterns in markdown prose outside backticks (e.g. backend/routes/fake.js)
  const barePathRegex = /\b([a-zA-Z0-9_\-]+\/[a-zA-Z0-9_\-./]+\.[a-zA-Z0-9]+)\b/g;
  while ((match = barePathRegex.exec(text)) !== null) {
    const bare = match[1].replace(/\\/g, '/');
    const isAllowed =
      allowedPaths.has(bare) ||
      Array.from(allowedPaths).some((ap) => ap === bare || ap.endsWith(`/${bare}`));

    if (!isAllowed) {
      return {
        valid: false,
        reason: `Referenced unquoted file path '${bare}' is not present in verified evidence packet`,
      };
    }
  }

  // Check any file-like tokens with recognized code/config extensions anywhere in text (bare or backticked)
  const fileTokenRegex =
    /\b([a-zA-Z0-9_\-./]+\.(?:tsx?|jsx?|json|ya?ml|env(?:[a-zA-Z0-9._\-]+)?|config|md|css|html|mjs|cjs))\b/gi;
  let fileMatch: RegExpExecArray | null;
  while ((fileMatch = fileTokenRegex.exec(text)) !== null) {
    const rawFile = fileMatch[1].replace(/\\/g, '/');
    if (/^\d+\.\d+$/.test(rawFile)) continue;
    const baseName = rawFile.split('/').pop() || rawFile;

    const isAllowed =
      allowedPaths.has(rawFile) ||
      allowedPaths.has(baseName) ||
      Array.from(allowedPaths).some(
        (ap) =>
          ap === rawFile ||
          ap === baseName ||
          ap.endsWith(`/${rawFile}`) ||
          ap.endsWith(`/${baseName}`)
      );

    if (!isAllowed) {
      return {
        valid: false,
        reason: `Referenced file '${rawFile}' is not present in verified evidence packet`,
      };
    }
  }

  // 9. Unsupported technology and architecture claim check (>= 40 terms)
  // Collect full searchable text of verified evidence
  let packetCorpus = '';
  const allowedNumbers = new Set<string>();

  if (evidencePacket) {
    packetCorpus = JSON.stringify(evidencePacket).toLowerCase();

    // Collect verified numbers from evidencePacket
    if (evidencePacket.languages && Array.isArray(evidencePacket.languages)) {
      let totalFiles = 0;
      for (const l of evidencePacket.languages) {
        if (typeof l.fileCount === 'number') {
          allowedNumbers.add(String(l.fileCount));
          totalFiles += l.fileCount;
        }
        if (typeof l.percentage === 'number') {
          allowedNumbers.add(String(l.percentage));
        }
      }
      allowedNumbers.add(String(totalFiles));
      if (evidencePacket.configFiles && Array.isArray(evidencePacket.configFiles)) {
        allowedNumbers.add(String(totalFiles + evidencePacket.configFiles.length));
        allowedNumbers.add(String(evidencePacket.configFiles.length));
      }
    }

    if (evidencePacket.architecture?.modules && Array.isArray(evidencePacket.architecture.modules)) {
      allowedNumbers.add(String(evidencePacket.architecture.modules.length));
      for (const m of evidencePacket.architecture.modules) {
        if (typeof m.fileCount === 'number') allowedNumbers.add(String(m.fileCount));
      }
    }

    if (evidencePacket.architecture?.connections && Array.isArray(evidencePacket.architecture.connections)) {
      allowedNumbers.add(String(evidencePacket.architecture.connections.length));
      for (const c of evidencePacket.architecture.connections) {
        if (typeof c.count === 'number') allowedNumbers.add(String(c.count));
      }
    }

    if (evidencePacket.findingsSummary) {
      allowedNumbers.add(String(evidencePacket.findingsSummary.total || 0));
      if (evidencePacket.findingsSummary.bySeverity) {
        allowedNumbers.add(String(evidencePacket.findingsSummary.bySeverity.high || 0));
        allowedNumbers.add(String(evidencePacket.findingsSummary.bySeverity.medium || 0));
        allowedNumbers.add(String(evidencePacket.findingsSummary.bySeverity.low || 0));
        allowedNumbers.add(String(evidencePacket.findingsSummary.bySeverity.critical || 0));
      }
    }

    if (evidencePacket.journeys && Array.isArray(evidencePacket.journeys)) {
      allowedNumbers.add(String(evidencePacket.journeys.length));
      for (const j of evidencePacket.journeys) {
        if (j.steps && Array.isArray(j.steps)) {
          allowedNumbers.add(String(j.steps.length));
          for (const s of j.steps) {
            allowedNumbers.add(String(s.stepIndex));
          }
        }
      }
    }

    if (evidencePacket.brokenCalls && Array.isArray(evidencePacket.brokenCalls)) {
      allowedNumbers.add(String(evidencePacket.brokenCalls.length));
      for (const b of evidencePacket.brokenCalls) {
        for (const note of b.notes || []) {
          const lineMatch = note.match(/line\s+(\d+)/i);
          if (lineMatch) allowedNumbers.add(lineMatch[1]);
        }
      }
    }

    if (evidencePacket.patterns && Array.isArray(evidencePacket.patterns)) {
      allowedNumbers.add(String(evidencePacket.patterns.length));
    }
  } else {
    // If no evidencePacket object passed, fallback to allowedPaths corpus
    packetCorpus = Array.from(allowedPaths).join(' ').toLowerCase();
  }

  const textLower = text.toLowerCase();

  for (const term of UNSUPPORTED_TECH_TERMS) {
    const escapedTerm = term.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
    const termRegex = new RegExp(`\\b${escapedTerm}\\b`, 'gi');
    if (termRegex.test(text)) {
      // Special rule 1: "jwt"
      // Allowed ONLY as literal token "JWT_SECRET" (env variable name)
      if (term === 'jwt') {
        // Find all occurrences of jwt in text
        let jwtMatch: RegExpExecArray | null;
        const jwtFind = /\bjwt\b/gi;
        let hasUnauthorizedJwt = false;
        while ((jwtMatch = jwtFind.exec(text)) !== null) {
          const idx = jwtMatch.index;
          const after = text.substring(idx, idx + 10);
          if (after.toUpperCase() !== 'JWT_SECRET') {
            hasUnauthorizedJwt = true;
            break;
          }
        }
        if (hasUnauthorizedJwt) {
          return {
            valid: false,
            reason: `Contains unsupported technology/claim: 'jwt' (not present in evidence packet)`,
          };
        }
        continue;
      }

      // Special rule 2: "authentication" or "authorization"
      // Permitted ONLY if auth library (e.g. passport, jsonwebtoken, bcrypt) or auth file exists in evidence
      if (term === 'authentication' || term === 'authorization') {
        const hasAuthEvidence =
          /\b(passport|jsonwebtoken|bcrypt|auth\.js|authmiddleware\.js|authservice\.js)\b/i.test(
            packetCorpus
          );
        if (!hasAuthEvidence) {
          return {
            valid: false,
            reason: `Contains unsupported technology/claim: '${term}' (not present in evidence packet)`,
          };
        }
        continue;
      }

      // General check: term must appear in the evidence packet
      const escapedClean = term.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
      const corpusMatch = new RegExp(`\\b${escapedClean}\\b`, 'i');
      if (!corpusMatch.test(packetCorpus)) {
        return {
          valid: false,
          reason: `Contains unsupported technology/claim: '${term}' (not present in evidence packet)`,
        };
      }
    }
  }

  // 10. Unsupported numbers attached to files/endpoints/findings/steps
  if (evidencePacket && allowedNumbers.size > 0) {
    // Pattern 1: number then noun, e.g. "15 findings", "42 files"
    const numberEntityRegex1 =
      /\b(\d+(?:\.\d+)?)\s*(?:files?|code files?|endpoints?|findings?|high|medium|low|critical|steps?|modules?|links?|connections?|dialects?)\b/gi;
    let numMatch: RegExpExecArray | null;
    while ((numMatch = numberEntityRegex1.exec(text)) !== null) {
      const numStr = numMatch[1];
      if (!allowedNumbers.has(numStr)) {
        return {
          valid: false,
          reason: `Contains unsupported count/number attached to files/endpoints/findings: '${numStr}' (not present in evidence packet)`,
        };
      }
    }

    // Pattern 2: noun then number, e.g. "findings: 15", "findings of 15", "files: 42"
    const numberEntityRegex2 =
      /\b(?:findings?|files?|endpoints?|modules?|steps?)\s*[:=\s]\s*(\d+(?:\.\d+)?)\b/gi;
    while ((numMatch = numberEntityRegex2.exec(text)) !== null) {
      const numStr = numMatch[1];
      if (!allowedNumbers.has(numStr)) {
        return {
          valid: false,
          reason: `Contains unsupported count/number attached to files/endpoints/findings: '${numStr}' (not present in evidence packet)`,
        };
      }
    }

    const lineNumRegex = /\bline\s+(\d+)\b/gi;
    while ((numMatch = lineNumRegex.exec(text)) !== null) {
      const numStr = numMatch[1];
      if (!allowedNumbers.has(numStr)) {
        return {
          valid: false,
          reason: `Contains unsupported line number: '${numStr}' (not present in evidence packet)`,
        };
      }
    }

    // Pattern 3: percentage numbers attached to % or percent
    const percentageRegex = /\b(\d+(?:\.\d+)?)\s*(?:%|\b(?:percent|percentage)\b)/gi;
    while ((numMatch = percentageRegex.exec(text)) !== null) {
      const numStr = numMatch[1];
      if (!allowedNumbers.has(numStr)) {
        return {
          valid: false,
          reason: `Contains unsupported percentage: '${numStr}%' (not present in evidence packet)`,
        };
      }
    }
  }

  // 11. Env facts validation
  // Any sentence mentioning an env variable together with ".env.example", "template", "declared", or "defined"
  // is accepted only if declaredInTemplate is true for that name (unless explicitly negated, e.g. "not declared").
  if (evidencePacket?.envVariables && Array.isArray(evidencePacket.envVariables)) {
    const undeclaredVars = evidencePacket.envVariables
      .filter((v) => !v.declaredInTemplate)
      .map((v) => v.name);

    if (undeclaredVars.length > 0) {
      const sentences = text.split(/(?<=[.!?])\s+|\n+/);

      for (const sentence of sentences) {
        for (const varName of undeclaredVars) {
          const varRegex = new RegExp(`\\b${varName}\\b`, 'i');
          if (varRegex.test(sentence)) {
            const templateAssociationRegex = /(\.env\.example|template|declared|defined)/i;
            if (templateAssociationRegex.test(sentence)) {
              const negationRegex =
                /\b(not|never|neither|undeclared|without being|without|bina)\s+[^.!?]*\b(declared|defined|declaration|in\s+(the\s+)?template|in\s+\.env)/i;
              const directNotDeclared = /\b(is|are)?\s*(not|never)\s*(declared|defined)\b/i;
              const isNegated =
                negationRegex.test(sentence) ||
                directNotDeclared.test(sentence) ||
                /\b(declared|defined|declare|declaration)\s+nahi\b/i.test(sentence) ||
                /\bnahi\s+(declared|defined|declare|declaration)\b/i.test(sentence) ||
                /\bbina\s+[^.!?]*\bdeclar/i.test(sentence) ||
                new RegExp(`\\b${varName}\\b[^.!?]*\\bnahi\\b`, 'i').test(sentence) ||
                new RegExp(`\\bnahi\\b[^.!?]*\\b${varName}\\b`, 'i').test(sentence) ||
                /\bundeclared\b/i.test(sentence) ||
                /\bdeclaredInTemplate\s*(?:is\s*)?false\b/i.test(sentence) ||
                /\bdeclared\s*:\s*false\b/i.test(sentence) ||
                /\benv_undeclared\b/i.test(sentence);

              if (!isNegated) {
                return {
                  valid: false,
                  reason: `Env variable '${varName}' is not declared in template (.env.example)`,
                };
              }
            }
          }
        }
      }
    }
  }

  // 12. Soft completeness check for top findings
  let warning: string | undefined;
  if (evidencePacket?.topFindings && evidencePacket.topFindings.length > 0) {
    const topPaths = evidencePacket.topFindings.map((f) => f.path);
    const mentionsAny = topPaths.some((p) => {
      const base = p.split('/').pop() || p;
      return text.includes(p) || text.includes(base);
    });
    if (!mentionsAny) {
      warning = `Narrative does not mention any top finding paths (${topPaths.join(', ')})`;
    }
  }

  return { valid: true, warning };
}
