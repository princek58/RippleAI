import fs from 'node:fs';
import path from 'node:path';
import { Project, SyntaxKind, Node } from 'ts-morph';
import { resolveProjectFilesRoot } from './entrypointDetector.js';

export interface MountPoint {
  file: string;            // Normalized relative path where mount occurs
  line: number;            // 1-based line number of mount statement
  prefix: string;          // Extracted prefix, e.g. "/api/items" or "" or "Unknown"
  kind: 'app.use' | 'router.use' | 'require-inline' | 'router.route';
  targetFile: string;      // Normalized relative path of the mounted file
  isUnknown?: boolean;     // True if prefix is dynamic/non-literal
  isDelegation?: boolean;  // True if helper function call like registeredRouters(app)
  isDirectAppRoute?: boolean; // True if route defined directly on app object in server entrypoint
}

export interface FileImport {
  importerFile: string;
  targetFile: string;
  line: number;
}

export interface ProjectRouteDefinition {
  file: string;
  line: number;
  method: string;
  subpath: string;
}

export interface MountChain {
  targetFile: string;
  mounts: MountPoint[];    // Ordered from root server entry down to handler file
  composedPrefix: string;  // e.g. "/api/articles"
  isComplete: boolean;     // True if reaches a candidate server entrypoint
}

export function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '');
}

/**
 * Checks whether two relative file paths match, accounting for optional root directory nesting.
 */
export function pathsMatch(a: string, b: string): boolean {
  const normA = normalizePath(a);
  const normB = normalizePath(b);
  if (normA === normB) return true;
  if (normA.endsWith('/' + normB) || normB.endsWith('/' + normA)) return true;
  return false;
}

/**
 * Resolves a relative import/require specifier against the set of project files.
 */
export function resolveRelativeImport(
  sourceFilePath: string,
  specifier: string,
  allFilesSet: Set<string>
): string | null {
  if (!specifier.startsWith('.')) return null;
  const dir = path.dirname(sourceFilePath);
  const resolvedBase = normalizePath(path.join(dir, specifier));

  const extensions = [
    '',
    '.js',
    '.ts',
    '.jsx',
    '.tsx',
    '.mjs',
    '.cjs',
    '/index.js',
    '/index.ts',
    '/index.jsx',
    '/index.tsx',
    '/index.mjs',
    '/index.cjs',
  ];
  const baseWithoutExt = resolvedBase.replace(/\.(js|mjs|cjs|jsx|tsx|ts)$/i, '');
  const bases = [resolvedBase, baseWithoutExt];

  for (const b of bases) {
    for (const ext of extensions) {
      const candidate = normalizePath(b + ext);
      if (allFilesSet.has(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

function isClientFilePath(filePath: string): boolean {
  const norm = filePath.replace(/\\/g, '/').toLowerCase();
  return (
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
    norm.endsWith('.tsx')
  );
}

/**
 * Scans all candidate server and route files in a project directory to discover mount statements.
 */
export function scanProjectMounts(projectFilesDir: string): {
  allFiles: string[];
  allMounts: MountPoint[];
  allImports: FileImport[];
  allRoutes: ProjectRouteDefinition[];
} {
  const effectiveDir = resolveProjectFilesRoot(projectFilesDir) || projectFilesDir;
  const allFiles: string[] = [];
  function walk(d: string) {
    try {
      for (const f of fs.readdirSync(d)) {
        if (
          f === 'node_modules' ||
          f === '.git' ||
          f === 'dist' ||
          f === 'build' ||
          f === '.next' ||
          f === 'coverage'
        ) {
          continue;
        }
        const full = path.join(d, f);
        const stat = fs.statSync(full);
        if (stat.isDirectory()) {
          walk(full);
        } else if (/\.(js|ts|jsx|tsx|mjs|cjs)$/i.test(f)) {
          allFiles.push(normalizePath(path.relative(effectiveDir, full)));
        }
      }
    } catch {
      // Ignore read errors
    }
  }
  walk(effectiveDir);
  const allFilesSet = new Set(allFiles);

  const project = new Project({
    useInMemoryFileSystem: true,
    skipAddingFilesFromTsConfig: true,
    skipFileDependencyResolution: true,
    skipLoadingLibFiles: true,
    compilerOptions: { allowJs: true },
  });

  const allMounts: MountPoint[] = [];
  const allImports: FileImport[] = [];
  const allRoutes: ProjectRouteDefinition[] = [];

  for (const relPath of allFiles) {
    // Only inspect server/backend/routes files; skip client/frontend, UI, tests, and slices
    if (
      isClientFilePath(relPath) ||
      relPath.includes('.test.') ||
      relPath.includes('.spec.')
    ) {
      continue;
    }

    const full = path.join(effectiveDir, relPath);
    let content = '';
    try {
      content = fs.readFileSync(full, 'utf8');
    } catch {
      continue;
    }

    if (
      content.includes('createApi') ||
      content.includes('createSlice') ||
      content.includes('createAsyncThunk')
    ) {
      continue;
    }

    if (
      !content.includes('use') &&
      !content.includes('router') &&
      !content.includes('Router') &&
      !content.includes('route') &&
      !content.includes('routes') &&
      !content.includes('require') &&
      !content.includes('import')
    ) {
      continue;
    }

    let sourceFile;
    try {
      sourceFile = project.createSourceFile('/v/' + relPath, content, { overwrite: true });
    } catch {
      continue;
    }

    const imports = new Map<string, string>(); // identifier -> targetFilePath

    // Static imports: import x from '...'
    for (const imp of sourceFile.getImportDeclarations()) {
      const spec = imp.getModuleSpecifierValue();
      const target = resolveRelativeImport(relPath, spec, allFilesSet);
      if (target) {
        allImports.push({
          importerFile: relPath,
          targetFile: target,
          line: imp.getStartLineNumber(),
        });
        const def = imp.getDefaultImport();
        if (def) imports.set(def.getText(), target);
        imp.getNamedImports().forEach((n) => imports.set(n.getName(), target));
      }
    }

    // CommonJS require declarations: const x = require('...')
    for (const varDecl of sourceFile.getVariableDeclarations()) {
      const init = varDecl.getInitializer();
      if (init && Node.isCallExpression(init)) {
        const expr = init.getExpression();
        if (expr.getText() === 'require') {
          const args = init.getArguments();
          if (args.length > 0 && Node.isStringLiteral(args[0])) {
            const spec = args[0].getLiteralText();
            const target = resolveRelativeImport(relPath, spec, allFilesSet);
            if (target) {
              allImports.push({
                importerFile: relPath,
                targetFile: target,
                line: varDecl.getStartLineNumber(),
              });
              imports.set(varDecl.getName(), target);
            }
          }
        }
      }
    }

    // Re-exports: export { default } from './x'; export * from './x';
    for (const exp of sourceFile.getExportDeclarations()) {
      const spec = exp.getModuleSpecifierValue();
      if (spec) {
        const target = resolveRelativeImport(relPath, spec, allFilesSet);
        if (target) {
          allMounts.push({
            file: relPath,
            line: exp.getStartLineNumber(),
            prefix: '',
            kind: 'router.use',
            targetFile: target,
            isDelegation: true,
          });
          allImports.push({
            importerFile: relPath,
            targetFile: target,
            line: exp.getStartLineNumber(),
          });
        }
      }
    }

    // Default export assignments: export default router; or export = router;
    for (const exp of sourceFile.getExportAssignments()) {
      const expr = exp.getExpression();
      if (Node.isIdentifier(expr)) {
        const idName = expr.getText();
        if (imports.has(idName)) {
          const target = imports.get(idName)!;
          allMounts.push({
            file: relPath,
            line: exp.getStartLineNumber(),
            prefix: '',
            kind: 'router.use',
            targetFile: target,
            isDelegation: true,
          });
          allImports.push({
            importerFile: relPath,
            targetFile: target,
            line: exp.getStartLineNumber(),
          });
        }
      }
    }

    // CommonJS module.exports = router;
    for (const bin of sourceFile.getDescendantsOfKind(SyntaxKind.BinaryExpression)) {
      if (bin.getOperatorToken().getText() === '=') {
        const left = bin.getLeft().getText();
        if (left === 'module.exports' || left === 'exports.router' || left === 'exports.default') {
          const right = bin.getRight();
          if (Node.isIdentifier(right) && imports.has(right.getText())) {
            const target = imports.get(right.getText())!;
            allMounts.push({
              file: relPath,
              line: bin.getStartLineNumber(),
              prefix: '',
              kind: 'router.use',
              targetFile: target,
              isDelegation: true,
            });
            allImports.push({
              importerFile: relPath,
              targetFile: target,
              line: bin.getStartLineNumber(),
            });
          }
        }
      }
    }

    // Check calls: .use(...), .route(...), router delegation calls, inline require('./x')(app)
    for (const call of sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)) {
      const expr = call.getExpression();
      const line = call.getStartLineNumber();

      // Check helper call like registeredRouters(app)
      if (Node.isIdentifier(expr)) {
        const fnName = expr.getText();
        if (imports.has(fnName)) {
          const args = call.getArguments();
          const passesAppOrRouter = args.some((a) => {
            const t = a.getText().toLowerCase();
            return t === 'app' || t === 'router' || t === 'server';
          });
          if (passesAppOrRouter) {
            const target = imports.get(fnName)!;
            allMounts.push({
              file: relPath,
              line,
              prefix: '',
              kind: 'router.use',
              targetFile: target,
              isDelegation: true,
            });
          }
        }
      }

      // Check inline require call: require('./routes')(app)
      if (Node.isCallExpression(expr)) {
        const innerExpr = expr.getExpression();
        if (innerExpr.getText() === 'require') {
          const reqArgs = expr.getArguments();
          if (reqArgs.length > 0 && Node.isStringLiteral(reqArgs[0])) {
            const target = resolveRelativeImport(relPath, reqArgs[0].getLiteralText(), allFilesSet);
            if (target) {
              allMounts.push({
                file: relPath,
                line,
                prefix: '',
                kind: 'router.use',
                targetFile: target,
                isDelegation: true,
              });
              allImports.push({
                importerFile: relPath,
                targetFile: target,
                line,
              });
            }
          }
        }
      }

      if (Node.isPropertyAccessExpression(expr)) {
        const name = expr.getName().toLowerCase();
        const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'all'];

        if (HTTP_METHODS.includes(name)) {
          // Check chained: router.route('/subpath').method(...)
          const inner = expr.getExpression();
          if (Node.isCallExpression(inner)) {
            const innerExpr = inner.getExpression();
            if (
              Node.isPropertyAccessExpression(innerExpr) &&
              innerExpr.getName().toLowerCase() === 'route'
            ) {
              const routeArgs = inner.getArguments();
              if (routeArgs.length > 0 && Node.isStringLiteral(routeArgs[0])) {
                allRoutes.push({
                  file: relPath,
                  line,
                  method: name.toUpperCase(),
                  subpath: routeArgs[0].getLiteralText(),
                });
              }
            }
          } else {
            // Direct: router.get('/path', ...) or app.get('/path', ...)
            const args = call.getArguments();
            if (args.length >= 1 && Node.isStringLiteral(args[0])) {
              const callerText = expr.getExpression().getText().toLowerCase();
              if (callerText.includes('router') || callerText.includes('app')) {
                allRoutes.push({
                  file: relPath,
                  line,
                  method: name.toUpperCase(),
                  subpath: args[0].getLiteralText(),
                });
              }
            }
          }
        }

        if (name === 'route') {
          const args = call.getArguments();
          if (args.length > 0 && Node.isStringLiteral(args[0])) {
            allMounts.push({
              file: relPath,
              line,
              prefix: args[0].getLiteralText(),
              kind: 'router.route',
              targetFile: relPath,
            });
          }
        }

        if (name === 'use') {
          const caller = expr.getExpression().getText();
          const args = call.getArguments();
          if (args.length === 0) continue;

          let prefix = '';
          let isUnknown = false;
          let routerArgIdx = 0;

          if (Node.isStringLiteral(args[0])) {
            prefix = args[0].getLiteralText();
            routerArgIdx = 1;
          } else if (
            args.length >= 2 &&
            (imports.has(args[1].getText()) ||
              (Node.isCallExpression(args[1]) &&
                args[1].getExpression().getText() === 'require'))
          ) {
            // First arg is not string literal, but second arg is the router -> dynamic prefix!
            prefix = 'Unknown';
            isUnknown = true;
            routerArgIdx = 1;
          } else if (
            args.length === 1 ||
            (Node.isIdentifier(args[0]) && imports.has(args[0].getText())) ||
            (Node.isCallExpression(args[0]) &&
              args[0].getExpression().getText() === 'require')
          ) {
            prefix = '';
            routerArgIdx = 0;
          } else {
            // Non-literal or computed prefix
            prefix = 'Unknown';
            isUnknown = true;
            routerArgIdx = 1;
          }

          // Search remaining arguments for a target router (supports app.use(prefix, mw1, mw2, router))
          for (let i = routerArgIdx; i < args.length; i++) {
            const arg = args[i];
            let targetFile: string | null = null;
            let isInline = false;

            if (Node.isCallExpression(arg) && arg.getExpression().getText() === 'require') {
              const reqArgs = arg.getArguments();
              if (reqArgs.length > 0 && Node.isStringLiteral(reqArgs[0])) {
                targetFile = resolveRelativeImport(relPath, reqArgs[0].getLiteralText(), allFilesSet);
                isInline = true;
              }
            } else if (Node.isIdentifier(arg)) {
              const idName = arg.getText();
              if (imports.has(idName)) {
                targetFile = imports.get(idName)!;
              }
            }

            if (targetFile) {
              allMounts.push({
                file: relPath,
                line,
                prefix,
                kind: isInline
                  ? 'require-inline'
                  : caller.toLowerCase().includes('router')
                  ? 'router.use'
                  : 'app.use',
                targetFile,
                isUnknown,
              });
              allImports.push({
                importerFile: relPath,
                targetFile,
                line,
              });
            }
          }
        }
      }
    }

    try {
      project.removeSourceFile(sourceFile);
    } catch {
      // Ignore cleanup error
    }
  }

  return { allFiles, allMounts, allImports, allRoutes };
}

/**
 * Composes a mount prefix and a subpath into a single endpoint path.
 */
export function composeRoutePath(prefix: string, subpath: string): string {
  if (subpath === '*') return '*';
  if (!prefix || prefix === '/') {
    return subpath.startsWith('/') ? subpath : '/' + subpath;
  }
  const cleanPrefix = prefix.endsWith('/') ? prefix.slice(0, -1) : prefix;
  if (subpath === '/' || subpath === '') {
    return cleanPrefix;
  }
  const cleanSub = subpath.startsWith('/') ? subpath : '/' + subpath;
  return cleanPrefix + cleanSub;
}

/**
 * Composes prefix segments from multiple mount levels into a clean full path.
 */
export function composePrefixes(prefixes: Array<{ prefix: string; isUnknown?: boolean }>): string {
  if (prefixes.some((p) => p.isUnknown)) {
    return 'Unknown';
  }

  const parts: string[] = [];
  for (const item of prefixes) {
    const raw = item.prefix.trim();
    if (!raw || raw === '/') continue;
    const cleaned = raw.replace(/^\/+|\/+$/g, '');
    if (cleaned) {
      parts.push(cleaned);
    }
  }

  if (parts.length === 0) {
    return '/';
  }
  return '/' + parts.join('/');
}

/**
 * Traces backwards from handlerFile to discover all complete mount chains to root server entrypoints.
 */
export function resolveAllMountChains(
  handlerFile: string,
  allMounts: MountPoint[],
  serverEntrypoints: string[] = []
): MountChain[] {
  const normHandler = normalizePath(handlerFile);

  const mountsByTarget = new Map<string, MountPoint[]>();
  for (const m of allMounts) {
    if (m.kind === 'router.route' || pathsMatch(m.file, m.targetFile)) {
      continue;
    }
    const existing = mountsByTarget.get(m.targetFile) || [];
    existing.push(m);
    mountsByTarget.set(m.targetFile, existing);
  }

  function findParents(target: string): MountPoint[] {
    const direct = mountsByTarget.get(target);
    if (direct && direct.length > 0) return direct;
    for (const [tf, pts] of mountsByTarget.entries()) {
      if (pathsMatch(tf, target)) return pts;
    }
    return [];
  }

  function isServerEntry(file: string): boolean {
    return serverEntrypoints.some((sp) => pathsMatch(sp, file));
  }

  // If the handler file is itself a server entrypoint that creates the Express app,
  // its routes are defined directly on the app at prefix '/' with confidence Detected.
  if (isServerEntry(normHandler)) {
    return [
      {
        targetFile: normHandler,
        mounts: [
          {
            file: normHandler,
            line: 1,
            prefix: '/',
            kind: 'app.use',
            targetFile: normHandler,
            isUnknown: false,
            isDelegation: false,
            isDirectAppRoute: true,
          },
        ],
        composedPrefix: '/',
        isComplete: true,
      },
    ];
  }

  const directParents = findParents(normHandler);
  if (directParents.length === 0) {
    return [];
  }

  const results: MountChain[] = [];

  for (const directMount of directParents) {
    const visited = new Set<string>([normHandler]);
    const chain: MountPoint[] = [directMount];
    let currFile = directMount.file;

    while (currFile && !visited.has(currFile)) {
      visited.add(currFile);
      if (isServerEntry(currFile)) {
        break;
      }
      const parents = findParents(currFile);
      if (!parents || parents.length === 0) {
        break;
      }
      let chosen = parents[0];
      for (const p of parents) {
        if (isServerEntry(p.file)) {
          chosen = p;
          break;
        }
      }
      chain.push(chosen);
      currFile = chosen.file;
    }

    chain.reverse();
    const isComplete =
      chain.length > 0 &&
      (serverEntrypoints.length === 0 || isServerEntry(chain[0].file));

    if (isComplete || serverEntrypoints.length === 0) {
      const prefixItems = chain
        .filter((m) => !m.isDelegation)
        .map((m) => ({ prefix: m.prefix, isUnknown: m.isUnknown }));

      const composedPrefix = composePrefixes(prefixItems);

      results.push({
        targetFile: normHandler,
        mounts: chain,
        composedPrefix,
        isComplete: true,
      });
    }
  }

  return results;
}

/**
 * Resolves the ordered mount chain for a target route handler file.
 * Traces backwards from handlerFile to the root server entrypoint.
 */
export function resolveMountChain(
  handlerFile: string,
  allMounts: MountPoint[],
  serverEntrypoints: string[] = []
): MountChain {
  const chains = resolveAllMountChains(handlerFile, allMounts, serverEntrypoints);
  if (chains.length > 0) {
    return chains[0];
  }
  return {
    targetFile: normalizePath(handlerFile),
    mounts: [],
    composedPrefix: '/',
    isComplete: false,
  };
}

/**
 * Formats a mount point for display in journey steps.
 */
export function formatMountPointLabel(m: MountPoint): string {
  const baseName = path.basename(m.file);
  if (m.isDirectAppRoute) {
    return `${baseName} (routes defined on the app)`;
  }
  if (m.isUnknown) {
    return `${baseName} (dynamic mount)`;
  }
  if (m.isDelegation) {
    return `${baseName} (delegates router mounting)`;
  }
  const displayKind = m.kind === 'require-inline' ? 'app.use' : m.kind;
  if (!m.prefix || m.prefix === '/') {
    return `${baseName} (mounted at "/")`;
  }
  return `${baseName} (${displayKind}("${m.prefix}", ...))`;
}
