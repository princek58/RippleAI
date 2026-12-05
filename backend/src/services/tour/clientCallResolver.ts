import fs from 'node:fs';
import path from 'node:path';
import { Project, SyntaxKind, Node } from 'ts-morph';
import type { Confidence } from '../../types.js';
import { normalizePath, pathsMatch } from './mountResolver.js';
import { resolveProjectFilesRoot } from './entrypointDetector.js';

export interface ResolvedClientCall {
  callerFile: string;
  line: number;
  method: string;
  urlPattern: string;
  matchedEndpoint?: string;
  confidence: Confidence;
  via: 'direct' | 'axios-instance' | 'wrapper-function' | 'rtk-query';
  hasEnvOrUnknownBase?: boolean;
  originStripped?: string;
}

interface AxiosInstanceDef {
  varName: string;
  file: string;
  basePrefix: string;
  isEnv?: boolean;
  envName?: string;
}

interface WrapperFunctionDef {
  funcName: string;
  file: string;
  line: number;
  method: string;
  urlPattern: string;
  via: 'direct' | 'axios-instance' | 'wrapper-function' | 'rtk-query';
  confidence: Confidence;
  hasEnvOrUnknownBase?: boolean;
}

/**
 * Strips scheme and host (e.g. http://localhost:8070, https://api.example.com, /http://...)
 * from an endpoint or URL string, returning the clean path and the stripped origin (if any).
 */
export function stripUrlOrigin(rawUrl: string): { cleanUrl: string; originStripped?: string } {
  if (!rawUrl) return { cleanUrl: '' };
  let url = rawUrl.trim();
  const match = url.match(/^(\/?https?:\/*[^\/\s"'`)]+)(\/.*)?$/i);
  if (match) {
    const originStripped = match[1].replace(/^\//, '');
    let cleanUrl = match[2] || '/';
    if (!cleanUrl.startsWith('/')) cleanUrl = '/' + cleanUrl;
    return { cleanUrl, originStripped };
  }
  return { cleanUrl: url };
}

/**
 * Normalizes URL path parameters for uniform comparison across client calls and backend routes.
 * e.g. /users/${id} -> /users/:param
 *      /users/:id -> /users/:param
 *      http://localhost:8070/student/f/view -> /student/f/view
 */
export function normalizeParamPath(rawUrl: string): string {
  if (!rawUrl) return '/';

  // 1. Strip query string
  let url = rawUrl.split('?')[0].trim();

  // 2. Strip leading origin/protocol/host (e.g. http://localhost:8070, https://api.example.com, /http://...)
  const { cleanUrl } = stripUrlOrigin(url);
  url = cleanUrl;

  // 3. Normalize multiple slashes and ensure leading slash
  if (!url.startsWith('/')) {
    url = '/' + url;
  }
  url = url.replace(/\/+/g, '/');

  // 4. Strip trailing slash unless root '/'
  if (url.length > 1 && url.endsWith('/')) {
    url = url.slice(0, -1);
  }

  // 5. Replace template literal expressions ${...} or concatenation parts with :param
  url = url.replace(/\$\{[^}]+\}/g, ':param');

  // 6. Replace route parameter names :userId, :article, :id with generic :param
  url = url.replace(/\/:\w+/g, '/:param');

  return url;
}

/**
 * Checks whether a file path belongs to frontend/client application code.
 */
export function isClientFile(filePath: string, nodeType?: string, content?: string): boolean {
  if (nodeType === 'frontend') return true;
  const norm = normalizePath(filePath).toLowerCase();
  if (
    norm.startsWith('client/') ||
    norm.startsWith('frontend/') ||
    norm.includes('/client/') ||
    norm.includes('/frontend/') ||
    norm.includes('/components/') ||
    norm.includes('/pages/') ||
    norm.includes('/features/') ||
    norm.includes('/src/app/') ||
    norm.includes('/hooks/') ||
    norm.includes('/views/') ||
    norm.includes('/redux/') ||
    norm.includes('/store/') ||
    norm.endsWith('.jsx') ||
    norm.endsWith('.tsx') ||
    (norm.includes('/services/') &&
      (norm.includes('client') || norm.includes('frontend')))
  ) {
    return true;
  }
  if (content) {
    if (
      content.includes('createApi') ||
      content.includes('createSlice') ||
      content.includes('createAsyncThunk') ||
      (content.includes('axios') && !content.includes('express') && !content.includes('router'))
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Extracts the URL pattern from AST CallExpression argument or object literal.
 */
function extractUrlFromNode(node: Node): { url: string; isDynamic: boolean; hasEnvOrUnknownBase: boolean } {
  if (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node)) {
    return { url: node.getLiteralText(), isDynamic: false, hasEnvOrUnknownBase: false };
  }

  if (Node.isTemplateExpression(node)) {
    const head = node.getHead().getLiteralText();
    let text = head;
    let hasEnvOrUnknownBase = false;
    for (const span of node.getTemplateSpans()) {
      const expr = span.getExpression().getText();
      if (
        expr.includes('process.env') ||
        expr.includes('import.meta.env') ||
        /BASE|URL|HOST|API|SERVER/i.test(expr)
      ) {
        hasEnvOrUnknownBase = true;
      }
      text += ':param' + span.getLiteral().getLiteralText();
    }
    return { url: text, isDynamic: false, hasEnvOrUnknownBase };
  }

  if (Node.isBinaryExpression(node)) {
    // Binary string concatenation: BASE + '/path' or '/path/' + id
    const left = node.getLeft();
    const right = node.getRight();
    let leftUrl = '';
    let rightUrl = '';
    let hasEnvOrUnknownBase = false;
    if (Node.isStringLiteral(left) || Node.isNoSubstitutionTemplateLiteral(left)) {
      leftUrl = left.getLiteralText();
    } else {
      const leftText = left.getText();
      if (
        leftText.includes('process.env') ||
        leftText.includes('import.meta.env') ||
        /BASE|URL|HOST|API|SERVER/i.test(leftText)
      ) {
        hasEnvOrUnknownBase = true;
      }
      leftUrl = ':param';
    }
    if (Node.isStringLiteral(right) || Node.isNoSubstitutionTemplateLiteral(right)) {
      rightUrl = right.getLiteralText();
    } else {
      rightUrl = ':param';
    }
    const combined = (leftUrl === ':param' ? '' : leftUrl) + (rightUrl === ':param' ? '/:param' : rightUrl);
    return { url: combined || ':param', isDynamic: false, hasEnvOrUnknownBase };
  }

  return { url: 'Unknown / dynamic URL', isDynamic: true, hasEnvOrUnknownBase: false };
}

/**
 * Reads client files with ts-morph in memory (read-only) and resolves client API calls
 * to backend endpoints.
 */
export function resolveClientCalls(
  projectFilesDir: string,
  knownEndpoints: Array<{ method: string; path: string; handlerFile?: string }> = []
): ResolvedClientCall[] {
  const effectiveDir = resolveProjectFilesRoot(projectFilesDir) || projectFilesDir;
  if (!fs.existsSync(effectiveDir)) return [];

  // 1. Discover all client files
  const clientFiles: string[] = [];
  function walk(dir: string) {
    try {
      for (const item of fs.readdirSync(dir)) {
        if (
          item === 'node_modules' ||
          item === '.git' ||
          item === 'dist' ||
          item === 'build' ||
          item === '.next' ||
          item === 'coverage'
        ) {
          continue;
        }
        const full = path.join(dir, item);
        const stat = fs.statSync(full);
        if (stat.isDirectory()) {
          walk(full);
        } else if (/\.(js|jsx|ts|tsx)$/i.test(item)) {
          const rel = normalizePath(path.relative(effectiveDir, full));
          if (
            isClientFile(rel) &&
            !rel.includes('.test.') &&
            !rel.includes('.spec.') &&
            !rel.endsWith('.d.ts')
          ) {
            clientFiles.push(rel);
          }
        }
      }
    } catch {
      // Ignore directory read errors
    }
  }
  walk(effectiveDir);

  if (clientFiles.length === 0) return [];

  const project = new Project({
    useInMemoryFileSystem: true,
    skipAddingFilesFromTsConfig: true,
    skipFileDependencyResolution: true,
    skipLoadingLibFiles: true,
    compilerOptions: { allowJs: true, jsx: 1 },
  });

  const axiosInstances: AxiosInstanceDef[] = [];
  const wrapperFunctions: WrapperFunctionDef[] = [];
  const resolvedCalls: ResolvedClientCall[] = [];

  // PASS 1: Identify axios instances, RTK query definitions, and exported wrapper functions
  for (const relPath of clientFiles) {
    const full = path.join(effectiveDir, relPath);
    let content = '';
    try {
      content = fs.readFileSync(full, 'utf8');
    } catch {
      continue;
    }

    if (
      !content.includes('axios') &&
      !content.includes('fetch') &&
      !content.includes('createApi') &&
      !content.includes('fetchBaseQuery')
    ) {
      continue;
    }

    let sf;
    try {
      sf = project.createSourceFile('/c/' + relPath, content, { overwrite: true });
    } catch {
      continue;
    }

    // 1. Detect axios.create({ baseURL: ... })
    for (const varDecl of sf.getVariableDeclarations()) {
      const init = varDecl.getInitializer();
      if (init && Node.isCallExpression(init)) {
        const expr = init.getExpression();
        if (expr.getText() === 'axios.create') {
          const args = init.getArguments();
          let basePrefix = '';
          let isEnv = false;
          let envName = '';

          if (args.length > 0 && Node.isObjectLiteralExpression(args[0])) {
            const baseProp = args[0].getProperty('baseURL');
            if (baseProp && Node.isPropertyAssignment(baseProp)) {
              const baseInit = baseProp.getInitializer();
              if (baseInit) {
                const text = baseInit.getText();
                if (text.includes('process.env') || text.includes('import.meta.env')) {
                  isEnv = true;
                  const match = text.match(/(?:process\.env|import\.meta\.env)\.([a-zA-Z0-9_]+)/);
                  if (match) envName = match[1];
                  const literalMatch = text.match(/["'](https?:\/\/[^"']+|(?:\/[^"']*))["']/);
                  if (literalMatch) {
                    basePrefix = normalizeParamPath(literalMatch[1]);
                  }
                } else if (Node.isStringLiteral(baseInit)) {
                  basePrefix = normalizeParamPath(baseInit.getLiteralText());
                } else if (Node.isIdentifier(baseInit)) {
                  const idName = baseInit.getText();
                  if (content.includes(`const ${idName}`) || content.includes(`let ${idName}`)) {
                    if (content.includes('process.env') || content.includes('import.meta.env')) {
                      isEnv = true;
                      const match = content.match(/(?:process\.env|import\.meta\.env)\.([a-zA-Z0-9_]+)/);
                      if (match) envName = match[1];
                    }
                  }
                }
              }
            }
          }

          axiosInstances.push({
            varName: varDecl.getName(),
            file: relPath,
            basePrefix: basePrefix === '/' ? '' : basePrefix,
            isEnv,
            envName,
          });
        }
      }
    }

    // 2. Detect RTK Query createApi({ baseQuery: fetchBaseQuery({ baseUrl }), endpoints: ... })
    for (const call of sf.getDescendantsOfKind(SyntaxKind.CallExpression)) {
      if (call.getExpression().getText() === 'createApi') {
        const args = call.getArguments();
        if (args.length > 0 && Node.isObjectLiteralExpression(args[0])) {
          let baseUrl = '';
          const bqProp = args[0].getProperty('baseQuery');
          if (bqProp && Node.isPropertyAssignment(bqProp)) {
            const bqInit = bqProp.getInitializer();
            if (bqInit && Node.isCallExpression(bqInit)) {
              const bqArgs = bqInit.getArguments();
              if (bqArgs.length > 0 && Node.isObjectLiteralExpression(bqArgs[0])) {
                const urlProp = bqArgs[0].getProperty('baseUrl');
                if (urlProp && Node.isPropertyAssignment(urlProp)) {
                  const uInit = urlProp.getInitializer();
                  if (uInit && Node.isStringLiteral(uInit)) {
                    baseUrl = normalizeParamPath(uInit.getLiteralText());
                  }
                }
              }
            }
          }

          // Inspect endpoints builder
          const epProp = args[0].getProperty('endpoints');
          if (epProp && Node.isPropertyAssignment(epProp)) {
            const epInit = epProp.getInitializer();
            if (epInit && (Node.isArrowFunction(epInit) || Node.isFunctionExpression(epInit))) {
              const body = epInit.getBody();
              if (body) {
                for (const queryCall of body.getDescendantsOfKind(SyntaxKind.CallExpression)) {
                  const qExpr = queryCall.getExpression().getText();
                  let method = 'GET';
                  if (qExpr.endsWith('.query')) method = 'GET';
                  else if (qExpr.endsWith('.mutation')) method = 'POST';
                  else continue;

                  const qArgs = queryCall.getArguments();
                  if (qArgs.length > 0 && Node.isObjectLiteralExpression(qArgs[0])) {
                    const qProp = qArgs[0].getProperty('query');
                    if (qProp && Node.isPropertyAssignment(qProp)) {
                      const qi = qProp.getInitializer();
                      let rawUrl = '';
                      if (qi && (Node.isArrowFunction(qi) || Node.isFunctionExpression(qi))) {
                        const qb = qi.getBody();
                        if (qb) {
                          const extracted = extractUrlFromNode(qb);
                          rawUrl = extracted.url;
                        }
                      }
                      if (rawUrl && rawUrl !== 'Unknown / dynamic URL') {
                        const { cleanUrl, originStripped } = stripUrlOrigin(rawUrl);
                        const finalUrl = normalizeParamPath(baseUrl + (cleanUrl.startsWith('/') ? cleanUrl : '/' + cleanUrl));
                        resolvedCalls.push({
                          callerFile: relPath,
                          line: queryCall.getStartLineNumber(),
                          method,
                          urlPattern: finalUrl,
                          confidence: 'Detected',
                          via: 'rtk-query',
                          originStripped,
                        });
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }

    // 3. Detect exported API wrapper functions (e.g. export const getUsers = () => api.get('/users'))
    const exportedNames = new Set<string>();
    for (const exp of sf.getExportDeclarations()) {
      for (const named of exp.getNamedExports()) {
        exportedNames.add(named.getName());
      }
    }
    for (const exp of sf.getExportAssignments()) {
      const expr = exp.getExpression();
      if (Node.isIdentifier(expr)) {
        exportedNames.add(expr.getText());
      }
    }
    const baseName = path.basename(relPath, path.extname(relPath));
    exportedNames.add(baseName);

    const helperInspectCall = (fnName: string, call: Node, line: number) => {
      if (!Node.isCallExpression(call)) return;
      const expr = call.getExpression();
      const exprText = expr.getText();
      const args = call.getArguments();

      const httpMatch = exprText.match(/(?:axios|api|axiosInstance|\w+)\.(get|post|put|patch|delete)/i);
      if (httpMatch && args.length > 0) {
        const extracted = extractUrlFromNode(args[0]);
        if (extracted.url && !extracted.isDynamic) {
          wrapperFunctions.push({
            funcName: fnName,
            file: relPath,
            line,
            method: httpMatch[1].toUpperCase(),
            urlPattern: normalizeParamPath(extracted.url),
            via: 'wrapper-function',
            confidence: 'Detected',
          });
        }
        return;
      }

      if ((exprText === 'axios' || exprText === 'axiosInstance' || exprText.toLowerCase().includes('axios')) && args.length > 0) {
        const arg0 = args[0];
        if (Node.isObjectLiteralExpression(arg0)) {
          let method = 'GET';
          let urlPattern = '';
          for (const prop of arg0.getProperties()) {
            if (Node.isPropertyAssignment(prop)) {
              const name = prop.getName();
              const init = prop.getInitializer();
              if (name === 'method' && init && (Node.isStringLiteral(init) || Node.isNoSubstitutionTemplateLiteral(init))) {
                method = init.getLiteralText().toUpperCase();
              } else if (name === 'url' && init) {
                const extracted = extractUrlFromNode(init);
                urlPattern = extracted.url;
              }
            }
          }
          if (urlPattern && urlPattern !== 'Unknown / dynamic URL') {
            wrapperFunctions.push({
              funcName: fnName,
              file: relPath,
              line,
              method,
              urlPattern: normalizeParamPath(urlPattern),
              via: 'wrapper-function',
              confidence: 'Detected',
            });
          }
        }
      }
    };

    for (const fn of sf.getFunctions()) {
      const name = fn.getName() || baseName;
      const isExp = fn.isExported() || fn.isDefaultExport() || exportedNames.has(name);
      if (isExp) {
        for (const c of fn.getDescendantsOfKind(SyntaxKind.CallExpression)) {
          helperInspectCall(name, c, fn.getStartLineNumber());
        }
      }
    }

    for (const stmt of sf.getVariableStatements()) {
      for (const decl of stmt.getDeclarations()) {
        const name = decl.getName();
        const isExp = stmt.isExported() || exportedNames.has(name);
        if (isExp) {
          const init = decl.getInitializer();
          if (init && (Node.isArrowFunction(init) || Node.isFunctionExpression(init))) {
            for (const c of init.getDescendantsOfKind(SyntaxKind.CallExpression)) {
              helperInspectCall(name, c, decl.getStartLineNumber());
            }
          }
        }
      }
    }

    try {
      project.removeSourceFile(sf);
    } catch {}
  }

  // PASS 2: Scan all client files for direct axios/fetch calls, axios instance calls, and wrapper function calls
  for (const relPath of clientFiles) {
    const full = path.join(effectiveDir, relPath);
    let content = '';
    try {
      content = fs.readFileSync(full, 'utf8');
    } catch {
      continue;
    }

    let sf;
    try {
      sf = project.createSourceFile('/c2/' + relPath, content, { overwrite: true });
    } catch {
      continue;
    }

    // (A) Check direct axios methods or axiosInstance methods
    for (const call of sf.getDescendantsOfKind(SyntaxKind.CallExpression)) {
      const expr = call.getExpression();
      const line = call.getStartLineNumber();

      if (Node.isPropertyAccessExpression(expr)) {
        const callerName = expr.getExpression().getText();
        const methodName = expr.getName().toLowerCase();
        const validMethods = ['get', 'post', 'put', 'patch', 'delete'];

        if (validMethods.includes(methodName)) {
          const isDirectAxios = callerName === 'axios';
          const instanceDef = isDirectAxios
            ? undefined
            : axiosInstances.find(
                (inst) => inst.varName === callerName || callerName.toLowerCase().includes('axios')
              );

          if (isDirectAxios || instanceDef) {
            const args = call.getArguments();
            if (args.length > 0) {
              const extracted = extractUrlFromNode(args[0]);
              let urlPattern = extracted.url;
              let isDynamic = extracted.isDynamic;
              const { originStripped } = stripUrlOrigin(urlPattern);

              if (!isDynamic) {
                const basePrefix = instanceDef ? instanceDef.basePrefix : '';
                urlPattern = normalizeParamPath(
                  basePrefix ? `${basePrefix}/${urlPattern}` : urlPattern
                );
              }

              const confidence: Confidence = isDynamic
                ? 'Unknown'
                : instanceDef?.isEnv
                ? 'Likely'
                : 'Detected';

              resolvedCalls.push({
                callerFile: relPath,
                line,
                method: methodName.toUpperCase(),
                urlPattern,
                confidence,
                via: instanceDef ? 'axios-instance' : 'direct',
                hasEnvOrUnknownBase: Boolean(instanceDef?.isEnv || extracted.hasEnvOrUnknownBase),
                originStripped,
              });
            }
          }
        }
      }

      // (B) Check direct axios({ method, url }) calls (e.g. Conduit services)
      if (Node.isIdentifier(expr) && expr.getText() === 'axios') {
        const args = call.getArguments();
        if (args.length > 0 && Node.isObjectLiteralExpression(args[0])) {
          let urlPattern = '';
          let method = 'GET';
          let isDynamic = false;
          let hasEnv = false;

          const urlProp = args[0].getProperty('url');
          if (urlProp && Node.isPropertyAssignment(urlProp)) {
            const uInit = urlProp.getInitializer();
            if (uInit) {
              const extracted = extractUrlFromNode(uInit);
              urlPattern = extracted.url;
              isDynamic = extracted.isDynamic;
              hasEnv = extracted.hasEnvOrUnknownBase;
            }
          }

          const methodProp = args[0].getProperty('method');
          if (methodProp && Node.isPropertyAssignment(methodProp)) {
            const mInit = methodProp.getInitializer();
            if (mInit && Node.isStringLiteral(mInit)) {
              method = mInit.getLiteralText().toUpperCase();
            }
          }

          if (urlPattern) {
            const { cleanUrl, originStripped } = stripUrlOrigin(urlPattern);
            resolvedCalls.push({
              callerFile: relPath,
              line,
              method,
              urlPattern: normalizeParamPath(cleanUrl),
              confidence: isDynamic ? 'Unknown' : 'Detected',
              via: 'direct',
              hasEnvOrUnknownBase: hasEnv,
              originStripped,
            });
          }
        }
      }

      // (C) Check fetch calls: fetch('/path', ...), fetch(`${BASE}/path`), fetch(BASE + '/path')
      if (Node.isIdentifier(expr) && expr.getText() === 'fetch') {
        const args = call.getArguments();
        if (args.length > 0) {
          const extracted = extractUrlFromNode(args[0]);
          let method = 'GET';

          if (args.length > 1 && Node.isObjectLiteralExpression(args[1])) {
            const mProp = args[1].getProperty('method');
            if (mProp && Node.isPropertyAssignment(mProp)) {
              const mi = mProp.getInitializer();
              if (mi && Node.isStringLiteral(mi)) {
                method = mi.getLiteralText().toUpperCase();
              }
            }
          }

          const { cleanUrl, originStripped } = stripUrlOrigin(extracted.url);
          resolvedCalls.push({
            callerFile: relPath,
            line,
            method,
            urlPattern: extracted.isDynamic ? 'Unknown / dynamic URL' : normalizeParamPath(cleanUrl),
            confidence: extracted.isDynamic ? 'Unknown' : 'Detected',
            via: 'direct',
            hasEnvOrUnknownBase: extracted.hasEnvOrUnknownBase,
            originStripped,
          });
        }
      }

      // (D) Check calls to imported wrapper functions (e.g. userLogin(...), getArticles(...))
      if (Node.isIdentifier(expr)) {
        const fnName = expr.getText();
        const wrapper = wrapperFunctions.find((w) => w.funcName === fnName);
        if (wrapper && !pathsMatch(wrapper.file, relPath)) {
          resolvedCalls.push({
            callerFile: relPath,
            line,
            method: wrapper.method,
            urlPattern: wrapper.urlPattern,
            confidence: wrapper.confidence,
            via: 'wrapper-function',
            hasEnvOrUnknownBase: wrapper.hasEnvOrUnknownBase,
          });
        }
      }
    }

    try {
      project.removeSourceFile(sf);
    } catch {}
  }

  // PASS 3: Match calls against known backend endpoints
  for (const call of resolvedCalls) {
    if (call.urlPattern === 'Unknown / dynamic URL') continue;

    const normCallPath = normalizeParamPath(call.urlPattern);

    // 1. Exact match (path and method)
    const exact = knownEndpoints.find(
      (ep) =>
        ep.method.toUpperCase() === call.method.toUpperCase() &&
        normalizeParamPath(ep.path) === normCallPath
    );
    if (exact) {
      call.matchedEndpoint = exact.path;
      if (call.confidence !== 'Likely') call.confidence = 'Detected';
      continue;
    }

    // 2. Suffix match: ONLY allowed when base URL comes from unknown env/variable AND method matches
    // (Notice loose different-verb fallback is strictly removed!)
    if (call.hasEnvOrUnknownBase) {
      const suffixMatch = knownEndpoints.find(
        (ep) =>
          ep.method.toUpperCase() === call.method.toUpperCase() &&
          (ep.path.endsWith(normCallPath) ||
            normCallPath.endsWith(normalizeParamPath(ep.path)))
      );
      if (suffixMatch) {
        call.matchedEndpoint = suffixMatch.path;
        call.confidence = 'Likely';
      }
    }
  }

  return resolvedCalls;
}
