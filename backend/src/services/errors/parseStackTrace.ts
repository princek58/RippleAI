/**
 * backend/src/services/errors/parseStackTrace.ts
 *
 * Pure, deterministic, offline stack trace parser for JS/TS ecosystems.
 * Supports Node/V8, Chrome, Firefox/Safari, Webpack, Vite, TypeScript compiler,
 * React component stacks, "Caused by:" chains, unhandled rejections, require stacks,
 * and ESM import errors.
 *
 * Enforces truncation limits (<= 50 blocks, <= 200 frames per block) and performs
 * safe scrubbing of secrets, tokens, emails, and long hex/base64 strings.
 */

export type StackBlockKind = 'error' | 'cause' | 'unhandled_rejection' | 'react_component_stack';

export interface StackFrame {
  fn: string | null;
  rawPath: string;
  line: number | null;
  col: number | null;
  isNodeModules: boolean;
  isInternal: boolean;
  async?: boolean;
}

export interface ErrorBlock {
  kind: StackBlockKind;
  errorType: string;
  message: string;
  frames: StackFrame[];
}

export interface ParseStackTraceResult {
  blocks: ErrorBlock[];
  truncated: boolean;
}

export const MAX_INPUT_LENGTH = 20000;
export const MAX_BLOCKS = 50;
export const MAX_FRAMES_PER_BLOCK = 200;

// Secret and token patterns to scrub from message texts
const SECRET_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'token-param', regex: /#token=[a-f0-9]{16,}/gi },
  { name: 'token-query', regex: /(?:[?&]token=)[a-zA-Z0-9_-]{16,}/gi },
  { name: 'private-key', regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  { name: 'aws-key', regex: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: 'openai-key', regex: /\bsk-[a-zA-Z0-9_-]{20,}\b/g },
  { name: 'auth-header', regex: /(?:Bearer\s+)[a-zA-Z0-9._~+/-]{20,}/gi },
  { name: 'credential-kv', regex: /(?:key|secret|password|passwd|token|apikey|api_key)\s*[:=]\s*["']?[a-zA-Z0-9+/=._-]{16,}["']?/gi },
];

const EMAIL_REGEX = /[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+/g;
// Hex strings of 24+ chars (e.g. git shas, md5, sha256, Mongo ObjectIds)
const LONG_HEX_REGEX = /\b[0-9a-fA-F]{24,}\b/g;
// Base64 tokens of 24+ chars (containing both letters and digits, and maybe symbols + / = _)
const LONG_BASE64_TOKEN_REGEX = /\b(?=[a-zA-Z0-9+/=_-]{24,}\b)(?=[a-zA-Z]*[0-9])(?=[0-9]*[a-zA-Z])[a-zA-Z0-9+/=_-]{24,}\b/g;

/**
 * Scrubs secrets, emails, and sensitive tokens from error message text.
 */
export function scrubText(text: string): string {
  if (!text || typeof text !== 'string') return '';
  let scrubbed = text;

  // 1. Secret patterns
  for (const { regex } of SECRET_PATTERNS) {
    scrubbed = scrubbed.replace(regex, '[hidden]');
  }

  // 2. Email addresses
  scrubbed = scrubbed.replace(EMAIL_REGEX, '[hidden]');

  // 3. Long hex strings (>= 24 chars)
  scrubbed = scrubbed.replace(LONG_HEX_REGEX, '[hidden]');

  // 4. Long base64/entropy tokens (>= 24 chars)
  scrubbed = scrubbed.replace(LONG_BASE64_TOKEN_REGEX, '[hidden]');

  return scrubbed;
}

/**
 * Checks if a path points to node_modules
 */
export function isNodeModulesPath(rawPath: string): boolean {
  if (!rawPath) return false;
  return rawPath.includes('node_modules/') || rawPath.includes('node_modules\\');
}

/**
 * Checks if a path is a Node.js runtime internal module or browser internal
 */
export function isExternalPythonPath(rawPath: string): boolean {
  if (!rawPath) return false;
  const norm = rawPath.replace(/\\/g, '/').toLowerCase();
  return (
    norm.includes('site-packages') ||
    norm.includes('dist-packages') ||
    norm.includes('/.venv/') ||
    norm.includes('/venv/') ||
    norm.includes('/env/') ||
    norm.includes('/python3.') ||
    norm.includes('/lib/python') ||
    norm.includes('c:/python') ||
    norm.includes('python3')
  );
}

export function isInternalPath(rawPath: string): boolean {
  if (!rawPath) return false;
  const p = rawPath.trim();
  return (
    p.startsWith('node:') ||
    p.startsWith('internal/') ||
    p.includes('(node:internal/') ||
    p.includes('(internal/') ||
    p.startsWith('native') ||
    p === '<anonymous>'
  );
}

/**
 * Cleans raw file path: removes file:// scheme, webpack://, vite query strings, parens.
 */
export function cleanRawPath(p: string): string {
  if (!p) return '';
  let clean = p.trim();

  // Strip wrapping parens if any
  if (clean.startsWith('(') && clean.endsWith(')')) {
    clean = clean.slice(1, -1).trim();
  }

  // Strip file:// prefix (handling file:///C:/ or file:///home)
  if (clean.startsWith('file:///')) {
    clean = clean.slice(8);
  } else if (clean.startsWith('file://')) {
    clean = clean.slice(7);
  }

  // Strip webpack-internal:///./ or webpack:///./
  clean = clean.replace(/^webpack-internal:\/\/\/\.?\/?/, '');
  clean = clean.replace(/^webpack:\/\/\/\.?\/?/, '');

  // Strip query parameters (?t=1234, ?v=abcd, ?4a2b)
  clean = clean.replace(/\?[a-zA-Z0-9=_&.-]+$/, '');

  // Strip hash (#...)
  clean = clean.replace(/#[a-zA-Z0-9=_.-]+$/, '');

  return clean;
}

/**
 * Parses path, line, col from a string like "path/to/file.ts:13:22" or "src/file.ts(12,5)"
 */
function parsePathAndLocation(rawLoc: string): { path: string; line: number | null; col: number | null } {
  let str = rawLoc.trim();

  // Strip wrapping parens
  if (str.startsWith('(') && str.endsWith(')')) {
    str = str.slice(1, -1).trim();
  }

  // 1. Check for TypeScript compiler format: "path/to/file.ts(12,5)" or "(12)"
  const tsMatch = str.match(/^(.+?)\((\d+)(?:,(\d+))?\)$/);
  if (tsMatch) {
    const rawFilePath = tsMatch[1];
    const line = parseInt(tsMatch[2], 10);
    const col = tsMatch[3] ? parseInt(tsMatch[3], 10) : null;
    return { path: cleanRawPath(rawFilePath), line, col };
  }

  // 2. Trailing :line:col or :line from the end of string
  const lineColMatch = str.match(/:(\d+)(?::(\d+))?$/);
  let line: number | null = null;
  let col: number | null = null;
  let pathPart = str;

  if (lineColMatch) {
    line = parseInt(lineColMatch[1], 10);
    col = lineColMatch[2] ? parseInt(lineColMatch[2], 10) : null;
    pathPart = str.slice(0, lineColMatch.index);
  }

  return { path: cleanRawPath(pathPart), line, col };
}

/**
 * Parses a single frame line from V8, Firefox, Safari, React, or TypeScript.
 */
function parseFrameLine(line: string): StackFrame | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  // 1. V8: "at async NoticePage (src/pages/NoticePage.tsx:13:22)"
  //    "at new QueryBuilder (src/db/query.ts:10:5)"
  //    "at Object.<anonymous> (src/index.js:1:1)"
  //    "at src/pages/NoticePage.tsx:13:22"
  if (trimmed.startsWith('at ') || trimmed.startsWith('at\t')) {
    let rest = trimmed.slice(3).trim();
    let isAsync = false;
    if (rest.startsWith('async ')) {
      isAsync = true;
      rest = rest.slice(6).trim();
    }

    // Case A: Function name + paren-enclosed location: "fnName (loc)"
    const parenMatch = rest.match(/^(.*?)\s*\((.+)\)$/);
    if (parenMatch) {
      const fn = parenMatch[1].trim() || null;
      const { path, line: l, col: c } = parsePathAndLocation(parenMatch[2]);
      return {
        fn,
        rawPath: path,
        line: l,
        col: c,
        isNodeModules: isNodeModulesPath(path),
        isInternal: isInternalPath(path),
        ...(isAsync ? { async: true } : {}),
      };
    }

    // Case B: Direct location without paren: "src/pages/NoticePage.tsx:13:22"
    const { path, line: l, col: c } = parsePathAndLocation(rest);
    return {
      fn: null,
      rawPath: path,
      line: l,
      col: c,
      isNodeModules: isNodeModulesPath(path),
      isInternal: isInternalPath(path),
      ...(isAsync ? { async: true } : {}),
    };
  }

  // 2. Firefox / Safari: "fnName@path/to/file.js:13:22" or "@path/to/file.js:13:22"
  const ffMatch = trimmed.match(/^([^@]*)@(.+)$/);
  if (ffMatch) {
    const fn = ffMatch[1].trim() || null;
    const rawLoc = ffMatch[2].trim();
    const isLikelyPath = (
      (rawLoc.includes('/') || rawLoc.includes('\\') || rawLoc.startsWith('http:') || rawLoc.startsWith('https:') || rawLoc.startsWith('file:')) &&
      !rawLoc.includes(' ') &&
      !trimmed.startsWith('Error:') &&
      !trimmed.startsWith('TypeError:') &&
      !trimmed.startsWith('ReferenceError:')
    );
    if (isLikelyPath) {
      const { path, line: l, col: c } = parsePathAndLocation(rawLoc);
      return {
        fn,
        rawPath: path,
        line: l,
        col: c,
        isNodeModules: isNodeModulesPath(path),
        isInternal: isInternalPath(path),
      };
    }
  }

  // 3. Require stack entry: "- /app/backend/routes/fees.js"
  if (trimmed.startsWith('- ') && (trimmed.includes('/') || trimmed.includes('\\'))) {
    const p = trimmed.slice(2).trim();
    const { path, line: l, col: c } = parsePathAndLocation(p);
    return {
      fn: null,
      rawPath: path,
      line: l,
      col: c,
      isNodeModules: isNodeModulesPath(path),
      isInternal: isInternalPath(path),
    };
  }

  // 4. React component stack frame: "in Comp (at path:line)" or "at Comp (path:line)"
  const reactMatch = trimmed.match(/^(?:in|at)\s+([A-Za-z0-9_$.<>]+)\s*(?:\(at\s+|\()(.+?)\)?$/);
  if (reactMatch) {
    const fn = reactMatch[1].trim();
    const { path, line: l, col: c } = parsePathAndLocation(reactMatch[2]);
    return {
      fn,
      rawPath: path,
      line: l,
      col: c,
      isNodeModules: isNodeModulesPath(path),
      isInternal: isInternalPath(path),
    };
  }

  return null;
}

/**
 * Pure Stack Trace Parser.
 *
 * @param input Raw pasted text (max 20,000 chars)
 * @returns Structured blocks and truncation flag
 */
export function parseStackTrace(input: string): ParseStackTraceResult {
  if (!input || typeof input !== 'string') {
    return { blocks: [], truncated: false };
  }

  let truncated = false;
  let text = input;
  if (text.length > MAX_INPUT_LENGTH) {
    text = text.slice(0, MAX_INPUT_LENGTH);
    truncated = true;
  }

  const rawLines = text.split(/\r?\n/);
  const blocks: ErrorBlock[] = [];

  let currentBlock: ErrorBlock | null = null;
  let inRequireStack = false;
  let inPythonTraceback = false;
  let isPythonChainedCause = false;

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      inRequireStack = false;
      continue;
    }

    // Check for Python traceback boundary
    if (trimmed.startsWith('Traceback (most recent call last):')) {
      if (blocks.length >= MAX_BLOCKS) {
        truncated = true;
        break;
      }
      currentBlock = {
        kind: isPythonChainedCause ? 'cause' : 'error',
        errorType: 'Error',
        message: '',
        frames: [],
      };
      blocks.push(currentBlock);
      isPythonChainedCause = false;
      inPythonTraceback = true;
      inRequireStack = false;
      continue;
    }

    // Check for Python chained exception markers
    if (
      trimmed.includes('During handling of the above exception') ||
      trimmed.includes('The above exception was the direct cause')
    ) {
      isPythonChainedCause = true;
      inPythonTraceback = false;
      continue;
    }

    if (inPythonTraceback && currentBlock) {
      // 1. Python frame: File "path", line N, in fn
      const pyFrameMatch = trimmed.match(/^File\s+["']([^"']+)["'],\s*line\s+(\d+)(?:,\s*in\s+(.+))?$/);
      if (pyFrameMatch) {
        if (currentBlock.frames.length < MAX_FRAMES_PER_BLOCK) {
          const rawPath = pyFrameMatch[1];
          const lineNum = parseInt(pyFrameMatch[2], 10);
          const fn = pyFrameMatch[3] ? pyFrameMatch[3].trim() : null;
          currentBlock.frames.push({
            fn,
            rawPath,
            line: isNaN(lineNum) ? null : lineNum,
            col: null,
            isNodeModules: isExternalPythonPath(rawPath) || isNodeModulesPath(rawPath),
            isInternal: (rawPath.startsWith('<') && rawPath.endsWith('>')) || isInternalPath(rawPath),
          });
        }
        continue;
      }

      // 2. Python final error line: ErrorType: Message or ErrorType
      const pyErrorMatch = trimmed.match(/^([a-zA-Z_][a-zA-Z0-9_.]*)(?::\s*(.*))?$/);
      if (pyErrorMatch && !trimmed.startsWith('File "') && !trimmed.startsWith("File '")) {
        currentBlock.errorType = pyErrorMatch[1];
        currentBlock.message = scrubText(pyErrorMatch[2] || '');
        inPythonTraceback = false;
        continue;
      }

      // 3. Indented Python code line: skip
      if (line.startsWith(' ') || line.startsWith('\t')) {
        continue;
      }
    }

    // Check for TS compiler error line:
    // "src/pages/NoticePage.tsx(13,22): error TS2322: Type 'string' is not assignable to type 'number'."
    const tsErrorMatch = trimmed.match(/^(.+?\(\d+(?:,\d+)?\)):\s*(?:error|warning)\s+([A-Z0-9]+):\s*(.*)$/);
    if (tsErrorMatch) {
      if (blocks.length >= MAX_BLOCKS) {
        truncated = true;
        break;
      }
      const locStr = tsErrorMatch[1];
      const errorType = tsErrorMatch[2];
      const msg = scrubText(tsErrorMatch[3]);
      const { path, line: l, col: c } = parsePathAndLocation(locStr);

      const frame: StackFrame = {
        fn: null,
        rawPath: path,
        line: l,
        col: c,
        isNodeModules: isNodeModulesPath(path),
        isInternal: isInternalPath(path),
      };

      currentBlock = {
        kind: 'error',
        errorType,
        message: msg,
        frames: [frame],
      };
      blocks.push(currentBlock);
      inRequireStack = false;
      continue;
    }

    // Check for "Caused by:" boundary
    if (/^Caused by:\s*/i.test(trimmed)) {
      if (blocks.length >= MAX_BLOCKS) {
        truncated = true;
        break;
      }
      const causeText = trimmed.replace(/^Caused by:\s*/i, '');
      const colonIdx = causeText.indexOf(':');
      let errorType = 'Error';
      let message = causeText;
      if (colonIdx > 0 && !causeText.slice(0, colonIdx).includes(' ')) {
        errorType = causeText.slice(0, colonIdx).trim();
        message = causeText.slice(colonIdx + 1).trim();
      }

      currentBlock = {
        kind: 'cause',
        errorType,
        message: scrubText(message),
        frames: [],
      };
      blocks.push(currentBlock);
      inRequireStack = false;
      continue;
    }

    // Check for "UnhandledPromiseRejection" or "Unhandled rejection"
    if (/^Unhandled(?:Promise)?Rejection(?::|\s)/i.test(trimmed)) {
      if (blocks.length >= MAX_BLOCKS) {
        truncated = true;
        break;
      }
      const colonIdx = trimmed.indexOf(':');
      let message = colonIdx > 0 ? trimmed.slice(colonIdx + 1).trim() : trimmed;
      currentBlock = {
        kind: 'unhandled_rejection',
        errorType: 'UnhandledPromiseRejection',
        message: scrubText(message),
        frames: [],
      };
      blocks.push(currentBlock);
      inRequireStack = false;
      continue;
    }

    // Check for React component stack header:
    // "The above error occurred in the <Comp> component:"
    if (trimmed.startsWith('The above error occurred in the') || trimmed.startsWith('Consider adding an error boundary')) {
      if (blocks.length >= MAX_BLOCKS) {
        truncated = true;
        break;
      }
      currentBlock = {
        kind: 'react_component_stack',
        errorType: 'ReactComponentStack',
        message: scrubText(trimmed),
        frames: [],
      };
      blocks.push(currentBlock);
      inRequireStack = false;
      continue;
    }

    // Check for "Require stack:" indicator
    if (trimmed.startsWith('Require stack:')) {
      inRequireStack = true;
      continue;
    }

    // Try parsing as a stack frame line
    const frame = parseFrameLine(trimmed);
    if (frame) {
      if (!currentBlock) {
        // Unheaded frame block
        if (blocks.length >= MAX_BLOCKS) {
          truncated = true;
          break;
        }
        currentBlock = {
          kind: 'error',
          errorType: 'Error',
          message: 'Anonymous stack trace',
          frames: [],
        };
        blocks.push(currentBlock);
      }

      if (currentBlock.frames.length < MAX_FRAMES_PER_BLOCK) {
        currentBlock.frames.push(frame);
      } else {
        truncated = true;
      }
      continue;
    }

    // Check if line looks like an error header:
    // e.g. "TypeError: Cannot read properties of undefined (reading 'title')"
    // e.g. "Error [ERR_MODULE_NOT_FOUND]: Cannot find module '...'"
    // e.g. "ReferenceError: foo is not defined"
    // e.g. "Error: Connection refused"
    const headerMatch = trimmed.match(/^([A-Za-z0-9_$]+(?:\s*\[[A-Za-z0-9_]+\])?):\s*(.*)$/);
    if (headerMatch && !headerMatch[1].includes('/') && !headerMatch[1].includes('\\')) {
      if (blocks.length >= MAX_BLOCKS) {
        truncated = true;
        break;
      }
      const rawType = headerMatch[1].trim();
      const rawMsg = headerMatch[2].trim();

      // Extract bracketed code if any e.g. Error [ERR_MODULE_NOT_FOUND] -> ERR_MODULE_NOT_FOUND
      const bracketMatch = rawType.match(/\[([A-Za-z0-9_]+)\]/);
      const errorType = bracketMatch ? bracketMatch[1] : rawType;

      const frames: StackFrame[] = [];
      const esmImportMatch = rawMsg.match(/imported from\s+([^\s]+)/);
      if (esmImportMatch) {
        const p = esmImportMatch[1];
        const { path, line: l, col: c } = parsePathAndLocation(p);
        frames.push({
          fn: null,
          rawPath: path,
          line: l,
          col: c,
          isNodeModules: isNodeModulesPath(path),
          isInternal: isInternalPath(path),
        });
      }

      currentBlock = {
        kind: 'error',
        errorType,
        message: scrubText(rawMsg),
        frames,
      };
      blocks.push(currentBlock);
      inRequireStack = false;
      continue;
    }

    // If we're inside a block but no frames yet and line is non-empty message continuation
    if (currentBlock && currentBlock.frames.length === 0 && !inRequireStack) {
      if (currentBlock.message.length < 500) {
        currentBlock.message = scrubText(`${currentBlock.message} ${trimmed}`.trim());
      }
    }
  }

  return { blocks, truncated };
}
