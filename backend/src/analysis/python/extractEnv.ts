/**
 * backend/src/analysis/python/extractEnv.ts
 *
 * Pure, fault-tolerant Python environment variable read extractor.
 * Tokenizes source ignoring comments and strings, extracting:
 *   - os.environ["KEY"] / os.environ['KEY']
 *   - os.environ.get("KEY"[, default])
 *   - os.getenv("KEY"[, default])
 *   - environ["KEY"] / environ.get("KEY") (after `from os import environ`)
 *   - getenv("KEY"[, default]) (after `from os import getenv`)
 *
 * Literal keys are extracted; non-literal expressions are marked as isDynamic: true (no finding).
 * Never outputs secret values.
 */

export interface ExtractedPythonEnvRead {
  name: string;
  line: number;
  isDynamic: boolean;
  raw?: string;
}

interface Token {
  type: 'IDENT' | 'STRING' | 'PUNCT' | 'OP' | 'NEWLINE' | 'EOF';
  value: string;
  line: number;
  col: number;
}

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB hard limit
const TIME_BUDGET_MS = 2000; // 2 seconds hard time budget per file

export function tokenizeForEnv(source: string): Token[] {
  const startTime = Date.now();
  if (source.length > MAX_FILE_SIZE) {
    return [];
  }

  let text = source;
  if (text.charCodeAt(0) === 0xFEFF) {
    text = text.slice(1);
  }

  const tokens: Token[] = [];
  const n = text.length;
  let i = 0;
  let line = 1;
  let col = 1;

  try {
    while (i < n) {
      if (i % 8192 === 0 && Date.now() - startTime > TIME_BUDGET_MS) {
        break;
      }

      const c = text[i];

      // Newlines
      if (c === '\r' || c === '\n') {
        if (c === '\r' && i + 1 < n && text[i + 1] === '\n') {
          i += 2;
        } else {
          i += 1;
        }
        line++;
        col = 1;
        tokens.push({ type: 'NEWLINE', value: '\n', line: line - 1, col });
        continue;
      }

      // Explicit line continuation \
      if (c === '\\') {
        if (i + 1 < n && (text[i + 1] === '\r' || text[i + 1] === '\n')) {
          i++;
          if (text[i] === '\r' && i + 1 < n && text[i + 1] === '\n') i++;
          i++;
          line++;
          col = 1;
          continue;
        }
      }

      // Whitespace
      if (c === ' ' || c === '\t') {
        i++;
        col++;
        continue;
      }

      // Comments
      if (c === '#') { while (i < n && text[i] !== '\r' && text[i] !== '\n') { i++; } continue; }

      // Strings (raw, format, byte prefixes)
      let prefixLen = 0;
      while (i + prefixLen < n && /[rufbeRUFBE]/.test(text[i + prefixLen])) {
        prefixLen++;
      }
      const isQuote = i + prefixLen < n && (text[i + prefixLen] === "'" || text[i + prefixLen] === '"');
      if (isQuote) {
        i += prefixLen;
        col += prefixLen;
        const q = text[i];
        const isTriple = i + 2 < n && text[i + 1] === q && text[i + 2] === q;
        const strLine = line;
        const strCol = col;

        if (isTriple) {
          i += 3;
          col += 3;
          let strVal = '';
          while (i < n) {
            if (text[i] === q && i + 2 < n && text[i + 1] === q && text[i + 2] === q) {
              i += 3;
              col += 3;
              break;
            }
            if (text[i] === '\\' && i + 1 < n) {
              strVal += text[i + 1];
              i += 2;
              col += 2;
              continue;
            }
            if (text[i] === '\n' || text[i] === '\r') {
              if (text[i] === '\r' && i + 1 < n && text[i + 1] === '\n') i++;
              line++;
              col = 1;
              strVal += '\n';
            } else {
              strVal += text[i];
              col++;
            }
            i++;
          }
          tokens.push({ type: 'STRING', value: strVal, line: strLine, col: strCol });
          continue;
        } else {
          i += 1;
          col += 1;
          let strVal = '';
          while (i < n && text[i] !== q && text[i] !== '\r' && text[i] !== '\n') {
            if (text[i] === '\\' && i + 1 < n) {
              strVal += text[i + 1];
              i += 2;
              col += 2;
              continue;
            }
            strVal += text[i];
            i++;
            col++;
          }
          if (i < n && text[i] === q) {
            i++;
            col++;
          }
          tokens.push({ type: 'STRING', value: strVal, line: strLine, col: strCol });
          continue;
        }
      }

      // Punctuation
      if (c === '(' || c === ')' || c === '[' || c === ']' || c === '{' || c === '}' ||
          c === '.' || c === ',' || c === ':' || c === ';') {
        tokens.push({ type: 'PUNCT', value: c, line, col });
        i++;
        col++;
        continue;
      }

      // Identifiers & numbers
      if (/[a-zA-Z_0-9]/.test(c)) {
        let id = '';
        const idLine = line;
        const idCol = col;
        while (i < n && /[a-zA-Z_0-9]/.test(text[i])) {
          id += text[i];
          i++;
          col++;
        }
        tokens.push({ type: 'IDENT', value: id, line: idLine, col: idCol });
        continue;
      }

      // Operators and unknown chars
      tokens.push({ type: 'OP', value: c, line, col });
      i++;
      col++;
    }
  } catch {
    // Tolerant
  }

  tokens.push({ type: 'EOF', value: '', line, col });
  return tokens;
}

export function extractPythonEnvReads(source: string): ExtractedPythonEnvRead[] {
  if (!source || typeof source !== 'string') return [];

  const tokens = tokenizeForEnv(source);
  const reads: ExtractedPythonEnvRead[] = [];

  let hasEnvironImport = false;
  let hasGetenvImport = false;

  // Pass 1: detect imports from os
  for (let idx = 0; idx < tokens.length; idx++) {
    const t = tokens[idx];
    if (t.type === 'IDENT' && t.value === 'from') {
      const next1 = tokens[idx + 1];
      const next2 = tokens[idx + 2];
      if (next1 && next1.type === 'IDENT' && next1.value === 'os' &&
          next2 && next2.type === 'IDENT' && next2.value === 'import') {
        let j = idx + 3;
        while (j < tokens.length && tokens[j].type !== 'NEWLINE' && tokens[j].type !== 'EOF') {
          const item = tokens[j];
          if (item.type === 'IDENT' && item.value === 'environ') hasEnvironImport = true;
          if (item.type === 'IDENT' && item.value === 'getenv') hasGetenvImport = true;
          if (item.type === 'OP' && item.value === '*') {
            hasEnvironImport = true;
            hasGetenvImport = true;
          }
          j++;
        }
      }
    }
  }

  // Pass 2: find accesses
  for (let idx = 0; idx < tokens.length; idx++) {
    const cur = tokens[idx];
    const prev = idx > 0 ? tokens[idx - 1] : null;

    // A. os.environ["KEY"] or os.environ.get("KEY")
    if (cur.type === 'IDENT' && cur.value === 'os') {
      const dot = tokens[idx + 1];
      const member = tokens[idx + 2];
      if (dot && dot.type === 'PUNCT' && dot.value === '.' && member && member.type === 'IDENT') {
        if (member.value === 'environ') {
          const opBracket = tokens[idx + 3];
          if (opBracket && opBracket.type === 'PUNCT' && opBracket.value === '[') {
            const keyTok = tokens[idx + 4];
            if (keyTok && keyTok.type === 'STRING') {
              reads.push({ name: keyTok.value, line: cur.line, isDynamic: false });
            } else if (keyTok && keyTok.type !== 'PUNCT') {
              reads.push({ name: '', line: cur.line, isDynamic: true });
            }
          } else if (opBracket && opBracket.type === 'PUNCT' && opBracket.value === '.') {
            const getTok = tokens[idx + 4];
            const opParen = tokens[idx + 5];
            if (getTok && getTok.type === 'IDENT' && getTok.value === 'get' &&
                opParen && opParen.type === 'PUNCT' && opParen.value === '(') {
              const keyTok = tokens[idx + 6];
              if (keyTok && keyTok.type === 'STRING') {
                reads.push({ name: keyTok.value, line: cur.line, isDynamic: false });
              } else if (keyTok && keyTok.type !== 'PUNCT') {
                reads.push({ name: '', line: cur.line, isDynamic: true });
              }
            }
          }
        } else if (member.value === 'getenv') {
          const opParen = tokens[idx + 3];
          if (opParen && opParen.type === 'PUNCT' && opParen.value === '(') {
            const keyTok = tokens[idx + 4];
            if (keyTok && keyTok.type === 'STRING') {
              reads.push({ name: keyTok.value, line: cur.line, isDynamic: false });
            } else if (keyTok && keyTok.type !== 'PUNCT') {
              reads.push({ name: '', line: cur.line, isDynamic: true });
            }
          }
        }
      }
    }

    // B. environ["KEY"] or environ.get("KEY") (when imported)
    if (hasEnvironImport && cur.type === 'IDENT' && cur.value === 'environ') {
      if (!prev || prev.type !== 'PUNCT' || prev.value !== '.') {
        const next1 = tokens[idx + 1];
        if (next1 && next1.type === 'PUNCT' && next1.value === '[') {
          const keyTok = tokens[idx + 2];
          if (keyTok && keyTok.type === 'STRING') {
            reads.push({ name: keyTok.value, line: cur.line, isDynamic: false });
          } else if (keyTok && keyTok.type !== 'PUNCT') {
            reads.push({ name: '', line: cur.line, isDynamic: true });
          }
        } else if (next1 && next1.type === 'PUNCT' && next1.value === '.') {
          const getTok = tokens[idx + 2];
          const opParen = tokens[idx + 3];
          if (getTok && getTok.type === 'IDENT' && getTok.value === 'get' &&
              opParen && opParen.type === 'PUNCT' && opParen.value === '(') {
            const keyTok = tokens[idx + 4];
            if (keyTok && keyTok.type === 'STRING') {
              reads.push({ name: keyTok.value, line: cur.line, isDynamic: false });
            } else if (keyTok && keyTok.type !== 'PUNCT') {
              reads.push({ name: '', line: cur.line, isDynamic: true });
            }
          }
        }
      }
    }

    // C. getenv("KEY") (when imported)
    if (hasGetenvImport && cur.type === 'IDENT' && cur.value === 'getenv') {
      if (!prev || prev.type !== 'PUNCT' || prev.value !== '.') {
        const next1 = tokens[idx + 1];
        if (next1 && next1.type === 'PUNCT' && next1.value === '(') {
          const keyTok = tokens[idx + 2];
          if (keyTok && keyTok.type === 'STRING') {
            reads.push({ name: keyTok.value, line: cur.line, isDynamic: false });
          } else if (keyTok && keyTok.type !== 'PUNCT') {
            reads.push({ name: '', line: cur.line, isDynamic: true });
          }
        }
      }
    }
  }

  return reads;
}
