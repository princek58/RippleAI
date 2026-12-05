/**
 * backend/src/analysis/python/extractImports.ts
 * 
 * Pure, fault-tolerant Python import extractor.
 * Supports Python 2 and 3 constructs without native compilation or external dependencies.
 */

export interface ExtractedPythonImportName {
  name: string;
  alias: string | null;
}

export interface ExtractedPythonImport {
  kind: 'import' | 'from';
  module: string; // dotted, '' for "from . import x"
  level: number; // leading dots count
  names: ExtractedPythonImportName[];
  star: boolean;
  line: number;
  conditional: 'none' | 'try' | 'if' | 'except_importerror';
  lazy: boolean; // inside def/lambda/class body method
  futureImport: boolean;
  typeCheckingOnly: boolean; // under `if TYPE_CHECKING:`
}

export interface DynamicPythonImport {
  kind: 'importlib.import_module' | '__import__';
  line: number;
  literal: string | null;
}

export interface ExtractPythonImportsResult {
  imports: ExtractedPythonImport[];
  dynamic: DynamicPythonImport[];
  parseOk: boolean;
  errors: number;
}

interface Token {
  type: 'IDENT' | 'STRING' | 'PUNCT' | 'OP' | 'NEWLINE' | 'EOF';
  value: string;
  line: number;
  col: number;
  indent?: number;
}

interface BlockScope {
  type: 'def' | 'class' | 'try' | 'except_importerror' | 'if_type_checking' | 'if' | 'other';
  indent: number;
}

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB hard limit
const TIME_BUDGET_MS = 2000; // 2 seconds hard time budget per file

export function extractPythonImports(source: string, filePath = 'file.py'): ExtractPythonImportsResult {
  const startTime = Date.now();
  let errors = 0;
  let parseOk = true;

  if (source.length > MAX_FILE_SIZE) {
    return {
      imports: [],
      dynamic: [],
      parseOk: false,
      errors: 1,
    };
  }

  // Strip UTF-8 BOM if present
  let text = source;
  if (text.charCodeAt(0) === 0xFEFF) {
    text = text.slice(1);
  }

  const tokens: Token[] = [];
  const n = text.length;
  let i = 0;
  let line = 1;
  let col = 1;
  let parenDepth = 0;
  let atLineStart = true;
  let lineIndent = 0;

  try {
    while (i < n) {
      // Check time budget periodically
      if (i % 8192 === 0 && Date.now() - startTime > TIME_BUDGET_MS) {
        parseOk = false;
        errors++;
        break;
      }

      const c = text[i];

      // 1. Line endings & indentation
      if (c === '\r' || c === '\n') {
        if (c === '\r' && i + 1 < n && text[i + 1] === '\n') {
          i += 2;
        } else {
          i += 1;
        }
        line++;
        col = 1;
        if (parenDepth === 0) {
          tokens.push({ type: 'NEWLINE', value: '\n', line: line - 1, col, indent: lineIndent });
          atLineStart = true;
          lineIndent = 0;
        }
        continue;
      }

      // 2. Explicit line continuation \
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

      // 3. Whitespace & indentation calculation
      if (c === ' ' || c === '\t') {
        if (atLineStart && parenDepth === 0) {
          lineIndent += (c === '\t' ? 4 : 1);
        }
        i++;
        col++;
        continue;
      }

      // 4. Comments
      if (c === '#') {
        while (i < n && text[i] !== '\r' && text[i] !== '\n') {
          i++;
        }
        continue;
      }

      atLineStart = false;

      // 5. String literals (raw, unicode, format, byte, multiline triple-quotes)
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
        const strStartLine = line;
        const strStartCol = col;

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
          tokens.push({ type: 'STRING', value: strVal, line: strStartLine, col: strStartCol, indent: lineIndent });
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
          tokens.push({ type: 'STRING', value: strVal, line: strStartLine, col: strStartCol, indent: lineIndent });
          continue;
        }
      }

      // 6. Parentheses, brackets, and braces
      if (c === '(' || c === '[' || c === '{') {
        parenDepth++;
        tokens.push({ type: 'PUNCT', value: c, line, col, indent: lineIndent });
        i++;
        col++;
        continue;
      }
      if (c === ')' || c === ']' || c === '}') {
        if (parenDepth > 0) parenDepth--;
        tokens.push({ type: 'PUNCT', value: c, line, col, indent: lineIndent });
        i++;
        col++;
        continue;
      }

      // 7. Punctuation
      if (c === ';' || c === ',' || c === ':' || c === '.' || c === '*') {
        tokens.push({ type: 'PUNCT', value: c, line, col, indent: lineIndent });
        i++;
        col++;
        continue;
      }

      // 8. Identifiers & numbers
      if (/[a-zA-Z_0-9]/.test(c)) {
        let idStr = '';
        const idLine = line;
        const idCol = col;
        while (i < n && /[a-zA-Z_0-9]/.test(text[i])) {
          idStr += text[i];
          i++;
          col++;
        }
        tokens.push({ type: 'IDENT', value: idStr, line: idLine, col: idCol, indent: lineIndent });
        continue;
      }

      // 9. Other operators
      if (c.charCodeAt(0) < 32 || c === '?' || c === '!' || c === String.fromCharCode(36) || c.charCodeAt(0) > 127) {
        parseOk = false;
        errors++;
      }
      tokens.push({ type: 'OP', value: c, line, col, indent: lineIndent });
      i++;
      col++;
    }
  } catch {
    parseOk = false;
    errors++;
  }

  if (parenDepth > 0) {
    parseOk = false;
    errors++;
  }

  tokens.push({ type: 'EOF', value: '', line, col, indent: 0 });

  // Phase 2: Statement Parsing & Scope Tracking
  const imports: ExtractedPythonImport[] = [];
  const dynamic: DynamicPythonImport[] = [];
  const blockStack: BlockScope[] = [];

  let tIdx = 0;
  try {
    while (tIdx < tokens.length) {
      const cur = tokens[tIdx];
      if (cur.type === 'NEWLINE' || cur.type === 'EOF') {
        tIdx++;
        continue;
      }

      // Adjust blockStack based on indentation of statement
      const stmtIndent = cur.indent ?? 0;
      while (blockStack.length > 0 && stmtIndent <= blockStack[blockStack.length - 1].indent) {
        blockStack.pop();
      }

      // Collect statement tokens up to NEWLINE, semicolon, or EOF
      const stmtTokens: Token[] = [];
      while (
        tIdx < tokens.length &&
        tokens[tIdx].type !== 'NEWLINE' &&
        tokens[tIdx].type !== 'EOF' &&
        !(tokens[tIdx].type === 'PUNCT' && tokens[tIdx].value === ';')
      ) {
        stmtTokens.push(tokens[tIdx]);
        tIdx++;
      }
      if (tIdx < tokens.length && tokens[tIdx].type === 'PUNCT' && tokens[tIdx].value === ';') {
        tIdx++; // consume semicolon delimiter
      }

      if (stmtTokens.length === 0) continue;

      // Check for block header (ends with colon)
      const lastTok = stmtTokens[stmtTokens.length - 1];
      if (lastTok.type === 'PUNCT' && lastTok.value === ':') {
        const firstTok = stmtTokens[0];
        const secondTok = stmtTokens[1];

        if (firstTok.type === 'IDENT' && firstTok.value === 'def') {
          blockStack.push({ type: 'def', indent: stmtIndent });
        } else if (firstTok.type === 'IDENT' && firstTok.value === 'async' && secondTok?.type === 'IDENT' && secondTok.value === 'def') {
          blockStack.push({ type: 'def', indent: stmtIndent });
        } else if (firstTok.type === 'IDENT' && firstTok.value === 'class') {
          blockStack.push({ type: 'class', indent: stmtIndent });
        } else if (firstTok.type === 'IDENT' && firstTok.value === 'try') {
          blockStack.push({ type: 'try', indent: stmtIndent });
        } else if (firstTok.type === 'IDENT' && firstTok.value === 'except') {
          const hasImportError = stmtTokens.some((t) => t.type === 'IDENT' && (t.value === 'ImportError' || t.value === 'ModuleNotFoundError'));
          blockStack.push({ type: hasImportError ? 'except_importerror' : 'other', indent: stmtIndent });
        } else if (firstTok.type === 'IDENT' && (firstTok.value === 'if' || firstTok.value === 'elif')) {
          const hasTypeChecking = stmtTokens.some((t) => t.type === 'IDENT' && t.value === 'TYPE_CHECKING');
          blockStack.push({ type: hasTypeChecking ? 'if_type_checking' : 'if', indent: stmtIndent });
        }
      }

      // Determine context attributes from current blockStack
      const isLazy = blockStack.some((b) => b.type === 'def');
      const isTypeChecking = blockStack.some((b) => b.type === 'if_type_checking');
      let cond: 'none' | 'try' | 'if' | 'except_importerror' = 'none';
      if (blockStack.some((b) => b.type === 'except_importerror')) {
        cond = 'except_importerror';
      } else if (blockStack.some((b) => b.type === 'try')) {
        cond = 'try';
      } else if (blockStack.some((b) => b.type === 'if' || b.type === 'if_type_checking')) {
        cond = 'if';
      }

      // 1. `import` statement
      if (stmtTokens[0].type === 'IDENT' && stmtTokens[0].value === 'import') {
        let s = 1;
        while (s < stmtTokens.length) {
          const modParts: string[] = [];
          const modLine = stmtTokens[s]?.line || stmtTokens[0].line;
          while (s < stmtTokens.length && stmtTokens[s].type === 'IDENT') {
            modParts.push(stmtTokens[s].value);
            s++;
            if (s < stmtTokens.length && stmtTokens[s].type === 'PUNCT' && stmtTokens[s].value === '.') {
              s++; // consume dot
            } else {
              break;
            }
          }
          if (modParts.length === 0) {
            parseOk = false;
            errors++;
            break;
          }
          const modName = modParts.join('.');
          let alias: string | null = null;
          if (s < stmtTokens.length && stmtTokens[s].type === 'IDENT' && stmtTokens[s].value === 'as') {
            s++;
            if (s < stmtTokens.length && stmtTokens[s].type === 'IDENT') {
              alias = stmtTokens[s].value;
              s++;
            }
          }

          imports.push({
            kind: 'import',
            module: modName,
            level: 0,
            names: [{ name: modName, alias }],
            star: false,
            line: modLine,
            conditional: cond,
            lazy: isLazy,
            futureImport: modName === '__future__',
            typeCheckingOnly: isTypeChecking,
          });

          if (s < stmtTokens.length && stmtTokens[s].type === 'PUNCT' && stmtTokens[s].value === ',') {
            s++;
          } else {
            break;
          }
        }
      }

      // 2. `from` statement
      if (stmtTokens[0].type === 'IDENT' && stmtTokens[0].value === 'from') {
        let s = 1;
        let level = 0;
        // Count leading dots
        while (s < stmtTokens.length && stmtTokens[s].type === 'PUNCT' && stmtTokens[s].value === '.') {
          level++;
          s++;
        }

        // Module name components
        const modParts: string[] = [];
        const modLine = stmtTokens[0].line;
        while (s < stmtTokens.length && stmtTokens[s].type === 'IDENT' && stmtTokens[s].value !== 'import') {
          modParts.push(stmtTokens[s].value);
          s++;
          if (s < stmtTokens.length && stmtTokens[s].type === 'PUNCT' && stmtTokens[s].value === '.') {
            s++;
          } else {
            break;
          }
        }
        const modName = modParts.join('.');

        // Expect `import` keyword
        if (s < stmtTokens.length && stmtTokens[s].type === 'IDENT' && stmtTokens[s].value === 'import') {
          s++;
          // Check for star import
          if (s < stmtTokens.length && stmtTokens[s].type === 'PUNCT' && stmtTokens[s].value === '*') {
            imports.push({
              kind: 'from',
              module: modName,
              level,
              names: [{ name: '*', alias: null }],
              star: true,
              line: modLine,
              conditional: cond,
              lazy: isLazy,
              futureImport: modName === '__future__',
              typeCheckingOnly: isTypeChecking,
            });
          } else {
            // Comma or parenthesis-separated imported names
            const importedNames: ExtractedPythonImportName[] = [];
            while (s < stmtTokens.length) {
              if (stmtTokens[s].type === 'PUNCT' && (stmtTokens[s].value === '(' || stmtTokens[s].value === ')')) {
                s++;
                continue;
              }
              if (stmtTokens[s].type === 'IDENT') {
                const nameStr = stmtTokens[s].value;
                s++;
                let aliasStr: string | null = null;
                if (s < stmtTokens.length && stmtTokens[s].type === 'IDENT' && stmtTokens[s].value === 'as') {
                  s++;
                  if (s < stmtTokens.length && stmtTokens[s].type === 'IDENT') {
                    aliasStr = stmtTokens[s].value;
                    s++;
                  }
                }
                importedNames.push({ name: nameStr, alias: aliasStr });
              }
              if (s < stmtTokens.length && stmtTokens[s].type === 'PUNCT' && stmtTokens[s].value === ',') {
                s++;
              } else if (s < stmtTokens.length && stmtTokens[s].type === 'PUNCT' && stmtTokens[s].value === ')') {
                s++;
                break;
              } else if (s < stmtTokens.length && stmtTokens[s].type !== 'IDENT') {
                break;
              }
            }

            if (importedNames.length > 0) {
              imports.push({
                kind: 'from',
                module: modName,
                level,
                names: importedNames,
                star: false,
                line: modLine,
                conditional: cond,
                lazy: isLazy,
                futureImport: modName === '__future__',
                typeCheckingOnly: isTypeChecking,
              });
            }
          }
        }
      }

      // 3. Dynamic imports scanning in statement
      for (let k = 0; k < stmtTokens.length; k++) {
        const tok = stmtTokens[k];
        if (tok.type === 'IDENT' && tok.value === '__import__') {
          const next = stmtTokens[k + 1];
          if (next && next.type === 'PUNCT' && next.value === '(') {
            const arg = stmtTokens[k + 2];
            const literal = arg && arg.type === 'STRING' ? arg.value : null;
            dynamic.push({ kind: '__import__', line: tok.line, literal });
          }
        } else if (tok.type === 'IDENT' && tok.value === 'importlib') {
          if (stmtTokens[k + 1]?.value === '.' && stmtTokens[k + 2]?.value === 'import_module') {
            if (stmtTokens[k + 3]?.value === '(') {
              const arg = stmtTokens[k + 4];
              const literal = arg && arg.type === 'STRING' ? arg.value : null;
              dynamic.push({ kind: 'importlib.import_module', line: tok.line, literal });
            }
          }
        }
      }
    }
  } catch {
    parseOk = false;
    errors++;
  }

  return {
    imports,
    dynamic,
    parseOk,
    errors,
  };
}

