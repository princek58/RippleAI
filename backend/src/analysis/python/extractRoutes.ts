/**
 * backend/src/analysis/python/extractRoutes.ts
 *
 * Pure, fault-tolerant Python web route extractor.
 * Supports Flask, FastAPI, and Django route definitions without native compilation,
 * external dependencies, or runtime execution.
 */

import path from 'node:path';

export interface ExtractedPythonRoute {
  method: string; // 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'ANY'
  path: string; // normalized, :param style, e.g. '/api/v1/items/:item_id'
  file: string; // project-relative file path
  line: number;
  framework: 'flask' | 'fastapi' | 'django';
  handler: string | null;
  prefixResolved: boolean;
}

export interface ExtractPythonRoutesResult {
  routes: ExtractedPythonRoute[];
  dynamicRoutes: number;
}

interface RawRoute {
  framework: 'flask' | 'fastapi' | 'django';
  decoratorVar: string; // e.g. 'app', 'bp', 'items_bp', 'router'
  method: string; // 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'ANY'
  rawPath: string | null;
  line: number;
  handler: string | null;
  isDynamic: boolean;
}

interface BlueprintDecl {
  varName: string;
  urlPrefix: string | null;
  isDynamicPrefix: boolean;
  line: number;
}

interface RouterDecl {
  varName: string;
  prefix: string | null;
  isDynamicPrefix: boolean;
  line: number;
}

interface RegistrationCall {
  kind: 'flask_blueprint' | 'fastapi_router';
  callerVar: string;
  targetBase: string;
  targetProp: string | null;
  prefix: string | null;
  isDynamicPrefix: boolean;
  line: number;
}

interface DjangoInclude {
  prefix: string | null;
  targetModule: string | null;
  isDynamic: boolean;
  line: number;
}

interface ImportedSymbol {
  fromModule: string;
  originalName: string;
  level: number;
}

interface FileRouteExtraction {
  file: string;
  rawRoutes: RawRoute[];
  blueprints: BlueprintDecl[];
  routers: RouterDecl[];
  registrations: RegistrationCall[];
  djangoIncludes: DjangoInclude[];
  dynamicRoutes: number;
  importedVars: Map<string, ImportedSymbol>;
}

type TokenType = 'IDENT' | 'STRING' | 'OP' | 'PUNCT' | 'NEWLINE' | 'EOF';

interface Token {
  type: TokenType;
  value: string;
  line: number;
  col: number;
}

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB hard limit

/**
 * Tokenizes Python source into a stream of tokens, skipping comments and docstrings.
 */
export function tokenizePython(source: string): Token[] {
  if (source.length > MAX_FILE_SIZE) return [];

  let text = source;
  if (text.charCodeAt(0) === 0xFEFF) {
    text = text.slice(1);
  }

  const tokens: Token[] = [];
  const n = text.length;
  let i = 0;
  let line = 1;
  let col = 1;

  while (i < n) {
    const c = text[i];

    // Newlines
    if (c === '\r' || c === '\n') {
      if (c === '\r' && i + 1 < n && text[i + 1] === '\n') {
        i += 2;
      } else {
        i += 1;
      }
      tokens.push({ type: 'NEWLINE', value: '\n', line, col });
      line++;
      col = 1;
      continue;
    }

    // Line continuation \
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

    // Comments (# ...) - strictly skip until newline
    if (c === '#') {
      while (i < n && text[i] !== '\r' && text[i] !== '\n') {
        i++;
      }
      continue;
    }

    // String literals (single, double, triple-quotes, raw/format/byte prefixes)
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
        tokens.push({ type: 'STRING', value: strVal, line: strStartLine, col: strStartCol });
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
        tokens.push({ type: 'STRING', value: strVal, line: strStartLine, col: strStartCol });
        continue;
      }
    }

    // Identifiers & keywords
    if (/[a-zA-Z_]/.test(c)) {
      const idStartCol = col;
      let id = '';
      while (i < n && /[a-zA-Z0-9_]/.test(text[i])) {
        id += text[i];
        i++;
        col++;
      }
      tokens.push({ type: 'IDENT', value: id, line, col: idStartCol });
      continue;
    }

    // Punctuations and operators
    const punctChars = '()[]{},:;@=.+-*/%<>!&|^~';
    if (punctChars.includes(c)) {
      tokens.push({ type: c === '@' || c === '.' || c === '=' ? 'OP' : 'PUNCT', value: c, line, col });
      i++;
      col++;
      continue;
    }

    // Digits or unknown characters
    i++;
    col++;
  }

  tokens.push({ type: 'EOF', value: '', line, col });
  return tokens;
}

/**
 * Normalizes route path:
 * - Converts Django converters: `<int:id>` -> `:id`, `<str:name>` -> `:name`, `<slug:s>` -> `:s`, `<path:p>` -> `:p`, `<uuid:id>` -> `:id`
 * - Converts Flask converters: `<int:id>` -> `:id`, `<string:name>` -> `:name`, `<path:p>` -> `:p`
 * - Converts FastAPI path params: `{id}` -> `:id`, `{id:int}` -> `:id`
 * - Normalizes slashes: collapses `//+` to `/`, strips trailing slash except for root `/`
 */
export function normalizeRoutePath(rawPath: string): string {
  if (!rawPath) return '/';

  let p = rawPath.trim();

  // Django re_path named regex groups: (?P<name>pattern) -> :name
  p = p.replace(/\(\?P<([a-zA-Z0-9_]+)>[^)]+\)/g, ':$1');

  // Django & Flask converters: <type:name> or <name>
  p = p.replace(/<([a-zA-Z0-9_]+):([a-zA-Z0-9_]+)>/g, ':$2');
  p = p.replace(/<([a-zA-Z0-9_]+)>/g, ':$1');

  // FastAPI path params: {name:type} or {name}
  p = p.replace(/\{([a-zA-Z0-9_]+):[a-zA-Z0-9_]+\}/g, ':$1');
  p = p.replace(/\{([a-zA-Z0-9_]+)\}/g, ':$1');

  // Regex paths from re_path(r"^catalog/$")
  if (p.startsWith('^')) p = p.slice(1);
  if (p.endsWith('$')) p = p.slice(0, -1);
  p = p.replace(/\\\//g, '/');

  // Ensure leading slash
  if (!p.startsWith('/')) {
    p = '/' + p;
  }

  // Collapse multiple slashes
  p = p.replace(/\/+/g, '/');

  // Strip trailing slash unless root '/'
  if (p.length > 1 && p.endsWith('/')) {
    p = p.slice(0, -1);
  }

  return p || '/';
}

/**
 * Combines parent mount prefix with subpath
 */
export function combineRoutePath(parentPrefix: string | null, subPath: string | null): string {
  const normParent = parentPrefix ? normalizeRoutePath(parentPrefix) : '';
  const normSub = subPath ? normalizeRoutePath(subPath) : '';

  if (!normParent && !normSub) return '/';
  if (!normParent) return normSub;
  if (!normSub || normSub === '/') return normParent;

  const combined = (normParent === '/' ? '' : normParent) + (normSub.startsWith('/') ? normSub : '/' + normSub);
  return normalizeRoutePath(combined);
}

/**
 * Parses raw route definitions from a single Python file's token stream.
 */
export function parseFileTokens(tokens: Token[], filePath: string): FileRouteExtraction {
  const rawRoutes: RawRoute[] = [];
  const blueprints: BlueprintDecl[] = [];
  const routers: RouterDecl[] = [];
  const registrations: RegistrationCall[] = [];
  const djangoIncludes: DjangoInclude[] = [];
  let dynamicRoutes = 0;
  const importedVars = new Map<string, ImportedSymbol>();

  const len = tokens.length;
  let idx = 0;

  function peek(offset = 0): Token {
    return idx + offset < len ? tokens[idx + offset] : tokens[len - 1];
  }

  while (idx < len && peek().type !== 'EOF') {
    const tok = peek();

    // 1. Check for imports:
    // from X import Y as Z, A
    if (tok.type === 'IDENT' && tok.value === 'from') {
      idx++;
      let level = 0;
      while (idx < len && (peek().type === 'OP' && peek().value === '.')) {
        level++;
        idx++;
      }
      let modName = '';
      while (idx < len && peek().value !== 'import' && (peek().type === 'IDENT' || (peek().type === 'OP' && peek().value === '.'))) {
        modName += peek().value;
        idx++;
      }
      if (idx < len && peek().type === 'IDENT' && peek().value === 'import') {
        idx++; // skip 'import'

        // Could be parenthesized: from X import (a, b as c)
        let inParen = false;
        if (peek().type === 'PUNCT' && peek().value === '(') {
          inParen = true;
          idx++;
        }

        while (idx < len && peek().type !== 'EOF') {
          if (inParen && peek().type === 'PUNCT' && peek().value === ')') {
            idx++;
            break;
          }
          if (!inParen && peek().type === 'NEWLINE') {
            break;
          }

          if (peek().type === 'IDENT') {
            const origName = peek().value;
            idx++;
            let aliasName = origName;
            if (peek().type === 'IDENT' && peek().value === 'as') {
              idx++; // skip 'as'
              if (peek().type === 'IDENT') {
                aliasName = peek().value;
                idx++;
              }
            }
            importedVars.set(aliasName, { fromModule: modName, originalName: origName, level });
          } else {
            idx++;
          }
        }
      }
      continue;
    }

    // import X as Y, Z
    if (tok.type === 'IDENT' && tok.value === 'import') {
      idx++;
      while (idx < len && peek().type !== 'NEWLINE' && peek().type !== 'EOF') {
        if (peek().type === 'IDENT') {
          let mod = peek().value;
          idx++;
          while (idx < len && peek().type === 'OP' && peek().value === '.') {
            idx++;
            if (peek().type === 'IDENT') {
              mod += '.' + peek().value;
              idx++;
            }
          }
          let alias = mod.includes('.') ? mod.split('.').pop()! : mod;
          if (peek().type === 'IDENT' && peek().value === 'as') {
            idx++;
            if (peek().type === 'IDENT') {
              alias = peek().value;
              idx++;
            }
          }
          importedVars.set(alias, { fromModule: mod, originalName: alias, level: 0 });
        } else {
          idx++;
        }
      }
      continue;
    }

    // 2. Route decorators: @<var>.<method>(...) or @<var>.route(...)
    if (tok.type === 'OP' && tok.value === '@') {
      const atLine = tok.line;
      idx++; // skip '@'

      let decoratorVar = '';
      if (peek().type === 'IDENT') {
        decoratorVar = peek().value;
        idx++;
      }

      if (peek().type === 'OP' && peek().value === '.') {
        idx++; // skip '.'
        let verbOrRoute = '';
        if (peek().type === 'IDENT') {
          verbOrRoute = peek().value.toLowerCase();
          idx++;
        }

        if (peek().type === 'PUNCT' && peek().value === '(') {
          idx++; // skip '('

          // Determine method & path
          let method = 'GET';
          let framework: 'flask' | 'fastapi' = 'flask';
          let pathLiteral: string | null = null;
          let isDynamic = false;

          const HTTP_VERBS = ['get', 'post', 'put', 'delete', 'patch'];
          if (HTTP_VERBS.includes(verbOrRoute)) {
            method = verbOrRoute.toUpperCase();
            framework = decoratorVar.toLowerCase().includes('router') ? 'fastapi' : 'flask';
          } else if (verbOrRoute === 'route') {
            method = 'GET';
            framework = 'flask';
          }

          // Parse arguments inside decorator call
          let depth = 1;
          let argIdx = 0;
          const methodsList: string[] = [];

          while (idx < len && depth > 0) {
            const curr = peek();
            if (curr.type === 'PUNCT' && curr.value === '(') depth++;
            else if (curr.type === 'PUNCT' && curr.value === ')') {
              depth--;
              if (depth === 0) {
                idx++;
                break;
              }
            }

            // Path literal (first positional argument or path=...)
            if (depth === 1) {
              if (curr.type === 'STRING' && pathLiteral === null && !isDynamic) {
                pathLiteral = curr.value;
              } else if (
                curr.type === 'IDENT' &&
                curr.value === 'methods' &&
                peek(1).type === 'OP' &&
                peek(1).value === '='
              ) {
                idx += 2;
                if (peek().type === 'PUNCT' && peek().value === '[') {
                  idx++;
                  while (idx < len && !(peek().type === 'PUNCT' && peek().value === ']')) {
                    if (peek().type === 'STRING') {
                      methodsList.push(peek().value.toUpperCase());
                    }
                    idx++;
                  }
                }
                continue;
              } else if (
                curr.type === 'IDENT' &&
                argIdx === 0 &&
                !['methods', 'response_model', 'status_code', 'tags', 'summary'].includes(curr.value)
              ) {
                isDynamic = true;
              }
            }

            if (curr.type === 'PUNCT' && curr.value === ',' && depth === 1) {
              argIdx++;
            }
            idx++;
          }

          // Find handler name: def <handler_name>(...):
          let handler: string | null = null;
          while (idx < len && peek().line <= atLine + 3) {
            if (peek().type === 'IDENT' && (peek().value === 'def' || peek().value === 'async')) {
              if (peek().value === 'async') idx++;
              if (peek().type === 'IDENT' && peek().value === 'def') idx++;
              if (peek().type === 'IDENT') {
                handler = peek().value;
              }
              break;
            }
            idx++;
          }

          if (isDynamic) {
            dynamicRoutes++;
          } else if (pathLiteral !== null) {
            if (methodsList.length > 0) {
              for (const m of methodsList) {
                rawRoutes.push({
                  framework,
                  decoratorVar,
                  method: m,
                  rawPath: pathLiteral,
                  line: atLine,
                  handler,
                  isDynamic: false,
                });
              }
            } else {
              rawRoutes.push({
                framework,
                decoratorVar,
                method,
                rawPath: pathLiteral,
                line: atLine,
                handler,
                isDynamic: false,
              });
            }
          }
          continue;
        }
      }
    }

    // 3. Declarations:
    // Flask: bp = Blueprint("name", __name__, url_prefix="/prefix")
    // FastAPI: router = APIRouter(prefix="/prefix")
    if (tok.type === 'IDENT' && tok.value !== 'urlpatterns' && peek(1).type === 'OP' && peek(1).value === '=') {
      const varName = tok.value;
      idx += 2; // skip varName and '='

      let declType = '';
      if (peek().type === 'IDENT') {
        declType = peek().value;
      }

      if (declType === 'Blueprint') {
        idx++; // skip 'Blueprint'
        if (peek().type === 'PUNCT' && peek().value === '(') {
          idx++;
          let urlPrefix: string | null = null;
          let isDyn = false;
          let depth = 1;
          while (idx < len && depth > 0) {
            const curr = peek();
            if (curr.type === 'PUNCT' && curr.value === '(') depth++;
            else if (curr.type === 'PUNCT' && curr.value === ')') {
              depth--;
              if (depth === 0) {
                idx++;
                break;
              }
            }

            if (depth === 1 && curr.type === 'IDENT' && curr.value === 'url_prefix') {
              if (peek(1).type === 'OP' && peek(1).value === '=') {
                idx += 2;
                if (peek().type === 'STRING') {
                  urlPrefix = peek().value;
                } else {
                  isDyn = true;
                }
                continue;
              }
            }
            idx++;
          }
          blueprints.push({
            varName,
            urlPrefix,
            isDynamicPrefix: isDyn,
            line: tok.line,
          });
          continue;
        }
      } else if (declType === 'APIRouter') {
        idx++; // skip 'APIRouter'
        if (peek().type === 'PUNCT' && peek().value === '(') {
          idx++;
          let prefix: string | null = null;
          let isDyn = false;
          let depth = 1;
          while (idx < len && depth > 0) {
            const curr = peek();
            if (curr.type === 'PUNCT' && curr.value === '(') depth++;
            else if (curr.type === 'PUNCT' && curr.value === ')') {
              depth--;
              if (depth === 0) {
                idx++;
                break;
              }
            }

            if (depth === 1 && curr.type === 'IDENT' && curr.value === 'prefix') {
              if (peek(1).type === 'OP' && peek(1).value === '=') {
                idx += 2;
                if (peek().type === 'STRING') {
                  prefix = peek().value;
                } else {
                  isDyn = true;
                }
                continue;
              }
            }
            idx++;
          }
          routers.push({
            varName,
            prefix,
            isDynamicPrefix: isDyn,
            line: tok.line,
          });
          continue;
        }
      }
    }

    // 4. Registrations:
    // Flask: app.register_blueprint(bp, url_prefix="/api/v1")
    // FastAPI: app.include_router(items.router, prefix="/api/v2")
    //          api_router.include_router(login.router)
    if (tok.type === 'IDENT' && peek(1).type === 'OP' && peek(1).value === '.') {
      const callerVar = tok.value;
      idx += 2; // skip callerVar and '.'
      const methodIdent = peek().type === 'IDENT' ? peek().value : '';

      if (methodIdent === 'register_blueprint' || methodIdent === 'include_router') {
        const regKind: 'flask_blueprint' | 'fastapi_router' =
          methodIdent === 'register_blueprint' ? 'flask_blueprint' : 'fastapi_router';
        idx++; // skip method name
        if (peek().type === 'PUNCT' && peek().value === '(') {
          idx++;
          let targetBase = '';
          let targetProp: string | null = null;
          let prefix: string | null = null;
          let isDyn = false;
          let depth = 1;

          if (peek().type === 'IDENT') {
            targetBase = peek().value;
            idx++;
            if (peek().type === 'OP' && peek().value === '.' && peek(1).type === 'IDENT') {
              idx++; // skip '.'
              targetProp = peek().value;
              idx++;
            }
          }

          while (idx < len && depth > 0) {
            const curr = peek();
            if (curr.type === 'PUNCT' && curr.value === '(') depth++;
            else if (curr.type === 'PUNCT' && curr.value === ')') {
              depth--;
              if (depth === 0) {
                idx++;
                break;
              }
            }

            if (depth === 1 && curr.type === 'IDENT' && (curr.value === 'url_prefix' || curr.value === 'prefix')) {
              if (peek(1).type === 'OP' && peek(1).value === '=') {
                idx += 2;
                if (peek().type === 'STRING') {
                  prefix = peek().value;
                } else {
                  isDyn = true;
                }
                continue;
              }
            }
            idx++;
          }

          if (targetBase) {
            registrations.push({
              kind: regKind,
              callerVar,
              targetBase,
              targetProp,
              prefix,
              isDynamicPrefix: isDyn,
              line: tok.line,
            });
          }
          continue;
        }
      }
    }

    // 5. Django urlpatterns = [ path(...), re_path(...), ... ] or urlpatterns += [ ... ]
    const isDjangoAssign = peek(1).value === '=';
    const isDjangoPlusAssign = peek(1).value === '+' && peek(2).value === '=';
    if (tok.type === 'IDENT' && tok.value === 'urlpatterns' && (isDjangoAssign || isDjangoPlusAssign)) {
      idx += isDjangoAssign ? 2 : 3; // skip urlpatterns and '=' or '+='
      if (peek().type === 'PUNCT' && peek().value === '[') {
        idx++; // skip '['
        let listDepth = 1;

        while (idx < len && listDepth > 0) {
          const curr = peek();
          if (curr.type === 'PUNCT' && curr.value === '[') listDepth++;
          else if (curr.type === 'PUNCT' && curr.value === ']') {
            listDepth--;
            if (listDepth === 0) {
              idx++;
              break;
            }
          }

          // Inside urlpatterns list, look for path(...) or re_path(...)
          if (listDepth === 1 && curr.type === 'IDENT' && (curr.value === 'path' || curr.value === 're_path')) {
            const pathLine = curr.line;
            idx++; // skip path / re_path

            if (peek().type === 'PUNCT' && peek().value === '(') {
              idx++;
              let callDepth = 1;
              let pathStr: string | null = null;
              let isDyn = false;
              let viewIdent: string | null = null;
              let isInclude = false;
              let includeModule: string | null = null;
              let argNum = 0;

              while (idx < len && callDepth > 0) {
                const c2 = peek();
                if (c2.type === 'PUNCT' && c2.value === '(') callDepth++;
                else if (c2.type === 'PUNCT' && c2.value === ')') {
                  callDepth--;
                  if (callDepth === 0) {
                    idx++;
                    break;
                  }
                }

                if (callDepth === 1) {
                  // Keyword args: route='...', regex='...', view=...
                  if (c2.type === 'IDENT' && (c2.value === 'route' || c2.value === 'regex') && peek(1).value === '=') {
                    idx += 2;
                    if (peek().type === 'STRING') {
                      pathStr = peek().value;
                    } else {
                      isDyn = true;
                    }
                    continue;
                  }
                  if (c2.type === 'IDENT' && c2.value === 'view' && peek(1).value === '=') {
                    idx += 2;
                    // Could be view=include(...)
                    if (peek().type === 'IDENT' && peek().value === 'include') {
                      isInclude = true;
                      idx++;
                      if (peek().type === 'PUNCT' && peek().value === '(') {
                        idx++;
                        // Handle include(('catalog.urls', 'catalog')) or include('catalog.urls')
                        if (peek().type === 'PUNCT' && peek().value === '(') idx++;
                        if (peek().type === 'STRING') includeModule = peek().value;
                        while (idx < len && !(peek().type === 'PUNCT' && peek().value === ')')) idx++;
                        if (peek().type === 'PUNCT' && peek().value === ')') idx++;
                        continue;
                      }
                    } else if (peek().type === 'IDENT') {
                      viewIdent = peek().value;
                    }
                    continue;
                  }

                  // Positional args
                  if (argNum === 0) {
                    if (c2.type === 'STRING') {
                      pathStr = c2.value;
                    } else if (c2.type === 'IDENT') {
                      isDyn = true;
                    }
                  } else if (argNum === 1) {
                    // Check for include("...") or include(('...', ...))
                    if (c2.type === 'IDENT' && c2.value === 'include') {
                      isInclude = true;
                      idx++;
                      if (peek().type === 'PUNCT' && peek().value === '(') {
                        idx++;
                        if (peek().type === 'PUNCT' && peek().value === '(') idx++;
                        if (peek().type === 'STRING') {
                          includeModule = peek().value;
                        }
                        while (idx < len && !(peek().type === 'PUNCT' && peek().value === ')')) {
                          idx++;
                        }
                        if (peek().type === 'PUNCT' && peek().value === ')') idx++;
                        continue;
                      }
                    } else if (c2.type === 'IDENT') {
                      viewIdent = c2.value;
                    }
                  }
                }

                if (c2.type === 'PUNCT' && c2.value === ',' && callDepth === 1) {
                  argNum++;
                }
                idx++;
              }

              if (isDyn) {
                dynamicRoutes++;
              } else if (isInclude) {
                djangoIncludes.push({
                  prefix: pathStr,
                  targetModule: includeModule,
                  isDynamic: isDyn,
                  line: pathLine,
                });
              } else if (pathStr !== null) {
                rawRoutes.push({
                  framework: 'django',
                  decoratorVar: 'urlpatterns',
                  method: 'ANY',
                  rawPath: pathStr,
                  line: pathLine,
                  handler: viewIdent,
                  isDynamic: false,
                });
              }
              continue;
            }
          }

          idx++;
        }
        continue;
      }
    }

    idx++;
  }

  return {
    file: filePath,
    rawRoutes,
    blueprints,
    routers,
    registrations,
    djangoIncludes,
    dynamicRoutes,
    importedVars,
  };
}

/**
 * Resolves a module specifier to an existing file in allFiles.
 */
function resolveModuleFile(fromFile: string, modStr: string, level: number, allFiles: string[]): string | null {
  const normFromFile = fromFile.replace(/\\/g, '/');
  const fromDir = path.posix.dirname(normFromFile);

  let candidateRel = '';
  if (level > 0) {
    let dir = fromDir;
    for (let s = 1; s < level; s++) {
      dir = path.posix.dirname(dir);
    }
    candidateRel = modStr ? path.posix.join(dir, modStr.replace(/\./g, '/')) : dir;
  } else {
    candidateRel = modStr.replace(/\./g, '/');
  }

  for (const f of allFiles) {
    const normF = f.replace(/\\/g, '/');
    if (normF === `${candidateRel}.py` || normF.endsWith(`/${candidateRel}.py`)) return normF;
    if (normF === `${candidateRel}/__init__.py` || normF.endsWith(`/${candidateRel}/__init__.py`)) return normF;
  }
  return null;
}

/**
 * Extracts and resolves Python routes across project files.
 *
 * Implements prefix resolution:
 * - Flask: Blueprint url_prefix combined with cross-file app.register_blueprint(bp, url_prefix=...)
 * - FastAPI: APIRouter prefix combined with router-specific app.include_router(...) chains
 * - Django: path("...", include("app.urls")) resolved through project files
 */
export function extractProjectRoutes(
  files: Array<{ path: string; content?: string }> | Map<string, string>
): ExtractPythonRoutesResult {
  const filesList: Array<{ path: string; content: string }> = [];

  if (files instanceof Map) {
    for (const [p, c] of files.entries()) {
      filesList.push({ path: p, content: c });
    }
  } else if (Array.isArray(files)) {
    for (const f of files) {
      if (f.path && typeof f.content === 'string') {
        filesList.push({ path: f.path, content: f.content });
      }
    }
  }

  // Only inspect .py files
  const pyFiles = filesList.filter((f) => f.path.endsWith('.py'));
  const pyFilePaths = pyFiles.map((f) => f.path.replace(/\\/g, '/'));
  const extractions = new Map<string, FileRouteExtraction>();
  let totalDynamicRoutes = 0;

  for (const f of pyFiles) {
    try {
      const tokens = tokenizePython(f.content);
      const ext = parseFileTokens(tokens, f.path);
      extractions.set(f.path.replace(/\\/g, '/'), ext);
      totalDynamicRoutes += ext.dynamicRoutes;
    } catch {
      // Never throw on malformed input
    }
  }

  // Helper to resolve symbol identity across files
  function resolveTargetId(fromFile: string, targetBase: string, targetProp: string | null): string | null {
    const normFromFile = fromFile.replace(/\\/g, '/');
    const ext = extractions.get(normFromFile);
    if (!ext) return null;

    const imp = ext.importedVars.get(targetBase);
    if (imp) {
      if (targetProp) {
        // e.g. items.router where items was imported from app.api.routes
        // 1. Try if items is a submodule
        const submod = resolveModuleFile(normFromFile, `${imp.fromModule}.${imp.originalName}`, imp.level, pyFilePaths);
        if (submod) {
          return `${submod}::${targetProp}`;
        }
        // 2. Try if imp.fromModule is the file and items was imported symbol
        const modFile = resolveModuleFile(normFromFile, imp.fromModule, imp.level, pyFilePaths);
        if (modFile) {
          return `${modFile}::${targetProp}`;
        }
      } else {
        // e.g. api_router or auth_bp
        const submod = resolveModuleFile(normFromFile, `${imp.fromModule}.${imp.originalName}`, imp.level, pyFilePaths);
        if (submod) {
          return `${submod}::${imp.originalName}`;
        }
        const modFile = resolveModuleFile(normFromFile, imp.fromModule, imp.level, pyFilePaths);
        if (modFile) {
          return `${modFile}::${imp.originalName}`;
        }
      }
    }

    // Direct local declaration
    if (targetProp) {
      return `${normFromFile}::${targetProp}`;
    }
    return `${normFromFile}::${targetBase}`;
  }

  // 1. Routers declaration index: Map<routerId, { file: string; ownPrefix: string; isDynamic: boolean }>
  const routerDecls = new Map<string, { file: string; ownPrefix: string; isDynamic: boolean }>();
  for (const [file, ext] of extractions.entries()) {
    for (const r of ext.routers) {
      const id = `${file}::${r.varName}`;
      routerDecls.set(id, {
        file,
        ownPrefix: r.prefix || '',
        isDynamic: r.isDynamicPrefix,
      });
    }
  }

  // 2. Blueprint declaration index: Map<bpId, { file: string; ownPrefix: string; isDynamic: boolean }>
  const blueprintDecls = new Map<string, { file: string; ownPrefix: string; isDynamic: boolean }>();
  for (const [file, ext] of extractions.entries()) {
    for (const bp of ext.blueprints) {
      const id = `${file}::${bp.varName}`;
      blueprintDecls.set(id, {
        file,
        ownPrefix: bp.urlPrefix || '',
        isDynamic: bp.isDynamicPrefix,
      });
    }
  }

  // 3. Inclusion edges: childId -> Array<{ parentId: string; prefix: string; isDynamic: boolean }>
  const routerInclusions = new Map<string, Array<{ parentId: string; prefix: string; isDynamic: boolean }>>();
  const bpInclusions = new Map<string, Array<{ parentId: string; prefix: string; isDynamic: boolean }>>();

  for (const [file, ext] of extractions.entries()) {
    for (const reg of ext.registrations) {
      const isAppCaller = ['app', 'application', 'server'].includes(reg.callerVar.toLowerCase());
      const parentId = isAppCaller ? 'ROOT_APP' : `${file}::${reg.callerVar}`;
      const targetId = resolveTargetId(file, reg.targetBase, reg.targetProp);

      if (!targetId) continue;

      if (reg.kind === 'fastapi_router') {
        const list = routerInclusions.get(targetId) || [];
        list.push({
          parentId,
          prefix: reg.prefix || '',
          isDynamic: reg.isDynamicPrefix,
        });
        routerInclusions.set(targetId, list);
      } else if (reg.kind === 'flask_blueprint') {
        const list = bpInclusions.get(targetId) || [];
        list.push({
          parentId,
          prefix: reg.prefix || '',
          isDynamic: reg.isDynamicPrefix,
        });
        bpInclusions.set(targetId, list);
      }
    }
  }

  // 4. Resolve Router Mount Prefixes transitively (max depth 5, cycle-safe, outermost first)
  const resolvedRouterPrefixes = new Map<string, { prefix: string; prefixResolved: boolean }>();

  for (const [rId, decl] of routerDecls.entries()) {
    // Trace paths from rId back to ROOT_APP
    let curr = rId;
    let depth = 0;
    const visited = new Set<string>([rId]);
    const segments: Array<{ prefix: string; isDynamic: boolean }> = [];
    let reachedRoot = false;

    while (depth < 5) {
      const incs = routerInclusions.get(curr);
      if (!incs || incs.length === 0) break;

      // Pick first inclusion link
      const inc = incs[0];
      segments.unshift({ prefix: inc.prefix, isDynamic: inc.isDynamic });

      if (inc.parentId === 'ROOT_APP') {
        reachedRoot = true;
        break;
      }

      if (visited.has(inc.parentId)) break; // cycle
      visited.add(inc.parentId);
      curr = inc.parentId;
      depth++;
    }

    let combinedPrefix = '';
    let prefixResolved = reachedRoot && !decl.isDynamic;

    for (const seg of segments) {
      if (seg.isDynamic) {
        prefixResolved = false;
      } else if (seg.prefix) {
        combinedPrefix = combineRoutePath(combinedPrefix, seg.prefix);
      }
    }

    if (decl.ownPrefix) {
      combinedPrefix = combineRoutePath(combinedPrefix, decl.ownPrefix);
    }

    // If never included by anything, prefixResolved is false
    if (!reachedRoot && segments.length === 0) {
      prefixResolved = false;
    }

    resolvedRouterPrefixes.set(rId, { prefix: combinedPrefix, prefixResolved });
  }

  // 5. Resolve Blueprint Mount Prefixes
  const resolvedBpPrefixes = new Map<string, { prefix: string; prefixResolved: boolean }>();

  for (const [bpId, decl] of blueprintDecls.entries()) {
    const incs = bpInclusions.get(bpId);
    let combinedPrefix = '';
    let prefixResolved = false;

    if (incs && incs.length > 0) {
      const inc = incs[0];
      if (inc.parentId === 'ROOT_APP') {
        prefixResolved = !inc.isDynamic && !decl.isDynamic;
        combinedPrefix = combineRoutePath(inc.prefix, decl.ownPrefix);
      }
    } else {
      // Blueprint defined but never registered on app
      combinedPrefix = decl.ownPrefix;
      prefixResolved = false;
    }

    resolvedBpPrefixes.set(bpId, { prefix: combinedPrefix, prefixResolved });
  }

  // 6. Django includes resolution: Map<targetFilePath, { prefix: string; prefixResolved: boolean }>
  const djangoIncludePrefixes = new Map<string, { prefix: string; prefixResolved: boolean }>();
  for (const [file, ext] of extractions.entries()) {
    for (const inc of ext.djangoIncludes) {
      if (!inc.targetModule || inc.isDynamic) continue;

      const modulePath = inc.targetModule.replace(/\./g, '/') + '.py';
      const targetFile = pyFilePaths.find((p) => p.endsWith(modulePath) || p === modulePath);

      if (targetFile) {
        const prefix = inc.prefix ? normalizeRoutePath(inc.prefix) : '';
        djangoIncludePrefixes.set(targetFile, { prefix, prefixResolved: true });
      }
    }
  }

  // 7. Build final resolved routes
  const routes: ExtractedPythonRoute[] = [];

  for (const [file, ext] of extractions.entries()) {
    for (const raw of ext.rawRoutes) {
      let finalPath = '';
      let prefixResolved = true;

      if (raw.framework === 'flask') {
        const isApp = ['app', 'application', 'server'].includes(raw.decoratorVar.toLowerCase());
        if (isApp) {
          finalPath = normalizeRoutePath(raw.rawPath || '/');
          prefixResolved = true;
        } else {
          // Blueprint route: find corresponding blueprint
          // Could be declared in this file or imported from another file
          let bpId = `${file}::${raw.decoratorVar}`;
          const imp = ext.importedVars.get(raw.decoratorVar);
          if (imp) {
            const modFile = resolveModuleFile(file, imp.fromModule, imp.level, pyFilePaths);
            if (modFile) {
              bpId = `${modFile}::${imp.originalName}`;
            }
          }

          const mount = resolvedBpPrefixes.get(bpId);
          if (mount) {
            finalPath = combineRoutePath(mount.prefix, raw.rawPath);
            prefixResolved = mount.prefixResolved;
          } else {
            finalPath = normalizeRoutePath(raw.rawPath || '/');
            prefixResolved = false;
          }
        }
      } else if (raw.framework === 'fastapi') {
        const isApp = ['app', 'application'].includes(raw.decoratorVar.toLowerCase());
        if (isApp) {
          finalPath = normalizeRoutePath(raw.rawPath || '/');
          prefixResolved = true;
        } else {
          // APIRouter route: find corresponding router
          let rId = `${file}::${raw.decoratorVar}`;
          const imp = ext.importedVars.get(raw.decoratorVar);
          if (imp) {
            const modFile = resolveModuleFile(file, imp.fromModule, imp.level, pyFilePaths);
            if (modFile) {
              rId = `${modFile}::${imp.originalName}`;
            }
          }

          const mount = resolvedRouterPrefixes.get(rId);
          if (mount) {
            finalPath = combineRoutePath(mount.prefix, raw.rawPath);
            prefixResolved = mount.prefixResolved;
          } else {
            finalPath = normalizeRoutePath(raw.rawPath || '/');
            prefixResolved = false;
          }
        }
      } else if (raw.framework === 'django') {
        const inc = djangoIncludePrefixes.get(file);
        if (inc) {
          finalPath = combineRoutePath(inc.prefix, raw.rawPath);
          prefixResolved = inc.prefixResolved;
        } else {
          finalPath = normalizeRoutePath(raw.rawPath || '/');
          prefixResolved = true;
        }
      }

      routes.push({
        method: raw.method,
        path: finalPath,
        file,
        line: raw.line,
        framework: raw.framework,
        handler: raw.handler,
        prefixResolved,
      });
    }
  }

  // Sort deterministically: file, line, method, path
  routes.sort((a, b) => {
    const fileCmp = a.file.localeCompare(b.file);
    if (fileCmp !== 0) return fileCmp;
    if (a.line !== b.line) return a.line - b.line;
    const methodCmp = a.method.localeCompare(b.method);
    if (methodCmp !== 0) return methodCmp;
    return a.path.localeCompare(b.path);
  });

  return {
    routes,
    dynamicRoutes: totalDynamicRoutes,
  };
}

/**
 * Convenience single-file extractor
 */
export function extractRoutes(source: string, filePath = 'app.py'): ExtractPythonRoutesResult {
  return extractProjectRoutes([{ path: filePath, content: source }]);
}
