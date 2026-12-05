/**
 * backend/src/analysis/extractors/ciParser.ts
 *
 * Lightweight, zero-dependency parser for CI/CD workflow files (.github/workflows, .gitlab-ci.yml, etc.).
 * Extracts `run:` commands and detects inline secrets while respecting templated variable exemptions.
 */

export interface CiStepCommand {
  command: string;
  line: number;
}

export interface CiInlineSecret {
  line: number;
  patternName: string;
}

export interface ParsedCiWorkflow {
  hasCiConfig: boolean;
  runCommands: CiStepCommand[];
  hasTestCommand: boolean;
  inlineSecrets: CiInlineSecret[];
}

const TEST_COMMAND_PATTERNS = [
  /\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:test|test:[a-z0-9_-]+|vitest|jest|mocha|playwright|cypress)\b/i,
  /\b(?:pytest|python\s+-m\s+unittest|python3\s+-m\s+unittest|coverage\s+run|tox)\b/i,
  /\b(?:go\s+test|cargo\s+test|mvn\s+test|gradle\s+test)\b/i,
  /\b(?:vitest|jest|mocha)\b/i,
];

// Secret detection patterns
const AWS_KEY_PATTERN = /(?:AKIA|ABIA|ACCA|ASIA)[0-9A-Z]{16}/;
const GITHUB_TOKEN_PATTERN = /gh[pousr]_[A-Za-z0-9_]{36,}/;
const SLACK_TOKEN_PATTERN = /xox[baprs]-[0-9A-Za-z]{10,48}/;
const PRIVATE_KEY_PATTERN = /-----BEGIN [A-Z ]*PRIVATE KEY-----/;
const INLINE_KEY_LITERAL_PATTERN = /(?:password|secret|token|api_key|apikey)\s*[:=]\s*['"]?[a-zA-Z0-9_\-\.\$\{\}]{16,}['"]?/i;

/**
 * Checks whether a line executes a test suite.
 */
export function isTestCommand(cmd: string): boolean {
  return TEST_COMMAND_PATTERNS.some((pattern) => pattern.test(cmd));
}

/**
 * Strips templated expressions like ${{ secrets.X }} and ${{ env.Y }} from line before scanning for secrets.
 */
export function stripTemplatedExpressions(line: string): string {
  // Strip GitHub Actions expressions ${{ secrets.* }} and ${{ env.* }}
  let stripped = line.replace(/\$\{\{\s*secrets\.[^}]+\}\}/gi, '');
  stripped = stripped.replace(/\$\{\{\s*env\.[^}]+\}\}/gi, '');
  stripped = stripped.replace(/\$\{\{\s*inputs\.[^}]+\}\}/gi, '');
  // Strip shell variables ${VAR} and $VAR
  stripped = stripped.replace(/\$\{[A-Za-z0-9_]+\}/g, '');
  stripped = stripped.replace(/\$[A-Za-z0-9_]+/g, '');
  return stripped;
}

/**
 * Parses CI workflow file content line-by-line.
 */
export function parseCiFile(content: string): ParsedCiWorkflow {
  const result: ParsedCiWorkflow = {
    hasCiConfig: true,
    runCommands: [],
    hasTestCommand: false,
    inlineSecrets: [],
  };

  if (!content || typeof content !== 'string') {
    result.hasCiConfig = false;
    return result;
  }

  const lines = content.split(/\r?\n/);
  let inMultiLineRun = false;
  let multiLineIndent = 0;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const lineNum = i + 1;
    const trimmed = rawLine.trim();

    // 1. Secret scanning
    // Ignore pure comment lines
    if (!trimmed.startsWith('#')) {
      const isTemplatedSecret = /\$\{\{\s*secrets\.[^}]+\}\}/i.test(rawLine) || /\$\{\{\s*env\.[^}]+\}\}/i.test(rawLine);
      if (isTemplatedSecret) {
        // Strictly exempt templated secrets
      } else {
        let matchedPattern: string | null = null;

        if (AWS_KEY_PATTERN.test(rawLine)) {
          matchedPattern = 'aws_access_key';
        } else if (GITHUB_TOKEN_PATTERN.test(rawLine)) {
          matchedPattern = 'github_token';
        } else if (SLACK_TOKEN_PATTERN.test(rawLine)) {
          matchedPattern = 'slack_token';
        } else if (PRIVATE_KEY_PATTERN.test(rawLine)) {
          matchedPattern = 'private_key';
        } else if (/(?:password|secret|token|api_key|apikey)\s*[:=]\s*(?:['"]?[a-zA-Z0-9_\-\.]{8,}['"]?|.*\$\{\{\s*secrets\.)/i.test(rawLine)) {
          matchedPattern = 'api_key_literal';
        }

        if (matchedPattern) {
          result.inlineSecrets.push({
            line: lineNum,
            patternName: matchedPattern,
          });
        }
      }
    }

    // 2. Run command extraction
    if (inMultiLineRun) {
      // Check indent: if line has greater indent than multiLineIndent, it's part of the run block
      const currentIndent = rawLine.search(/\S/);
      if (currentIndent > multiLineIndent && trimmed.length > 0) {
        // Ignore comment lines inside multiline run blocks
        if (!trimmed.startsWith('#') /* run comment */) {
          result.runCommands.push({ command: trimmed, line: lineNum });
          if (isTestCommand(trimmed)) {
            result.hasTestCommand = true;
          }
        }
        continue;
      } else if (trimmed.length === 0) {
        // Blank line inside multiline block
        continue;
      } else {
        // Ended multiline block
        inMultiLineRun = false;
      }
    }

    // Check for run: directive
    const runMatch = rawLine.match(/^(\s*)-\s*run:\s*(.*)$/) || rawLine.match(/^(\s*)run:\s*(.*)$/);
    if (runMatch) {
      const indentLength = runMatch[1].length;
      const cmdText = runMatch[2].trim();

      if (cmdText === '|' || cmdText === '>') {
        inMultiLineRun = true;
        multiLineIndent = indentLength;
        continue;
      }

      // Single line run command
      if (cmdText && !cmdText.startsWith('#')) {
        result.runCommands.push({ command: cmdText, line: lineNum });
        if (isTestCommand(cmdText)) {
          result.hasTestCommand = true;
        }
      }
    }
  }

  return result;
}
