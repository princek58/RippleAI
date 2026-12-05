import fs from 'node:fs';
import path from 'node:path';

export interface ServerEntrypointCandidate {
  path: string;
  role: 'server';
  confidence: 'Detected' | 'Likely';
  reason: string;
  score: number;
}

/**
 * Resolves the effective root directory of a project's files.
 * If the unzipped storage folder contains a single root folder (e.g. project-main/),
 * unwraps it so file paths match the repository root and database node paths.
 */
export function resolveProjectFilesRoot(projectFilesDir?: string): string | undefined {
  if (!projectFilesDir || !fs.existsSync(projectFilesDir)) return projectFilesDir;
  try {
    const entries = fs.readdirSync(projectFilesDir);
    if (entries.length === 1) {
      const first = entries[0];
      const lower = first.toLowerCase();
      // Never unwrap functional project roots like 'server', 'backend', 'client', 'frontend', 'src'
      if (['server', 'backend', 'client', 'frontend', 'src', 'app'].includes(lower)) {
        return projectFilesDir;
      }
      const singlePath = path.join(projectFilesDir, first);
      if (fs.statSync(singlePath).isDirectory()) {
        return singlePath;
      }
    }
  } catch {}
  return projectFilesDir;
}

/**
 * Checks whether a relative path represents a non-server area such as routes, models,
 * controllers, database helpers, configs, or frontend source trees.
 */
function isExcludedServerPath(relPath: string): boolean {
  const norm = relPath.replace(/\\/g, '/').toLowerCase();
  return (
    norm.includes('/routes/') ||
    norm.startsWith('routes/') ||
    norm.includes('/router/') ||
    norm.startsWith('router/') ||
    norm.includes('/models/') ||
    norm.startsWith('models/') ||
    norm.includes('/model/') ||
    norm.startsWith('model/') ||
    norm.includes('/controllers/') ||
    norm.startsWith('controllers/') ||
    norm.includes('/controller/') ||
    norm.startsWith('controller/') ||
    norm.includes('/database/') ||
    norm.startsWith('database/') ||
    norm.includes('/config/') ||
    norm.startsWith('config/') ||
    norm.includes('/middlewares/') ||
    norm.startsWith('middlewares/') ||
    norm.includes('/middleware/') ||
    norm.startsWith('middleware/') ||
    norm.includes('client/src') ||
    norm.includes('frontend/src') ||
    norm.includes('.test.') ||
    norm.includes('.spec.') ||
    norm.includes('/test/') ||
    norm.includes('/tests/') ||
    norm.includes('vite.config') ||
    norm.includes('webpack.config') ||
    norm.includes('tailwind.config')
  );
}

/**
 * Resolves a file specifier relative to a base directory, testing extensions.
 */
function resolveTargetFile(
  projectFilesDir: string,
  baseDir: string,
  specifier: string
): string | null {
  if (!specifier) return null;
  const cleanSpec = specifier.replace(/^[./]+/, '');
  const directPath = path.resolve(baseDir, cleanSpec);
  try {
    if (fs.existsSync(directPath) && fs.statSync(directPath).isFile()) {
      return path.relative(projectFilesDir, directPath).replace(/\\/g, '/');
    }
  } catch {
    // Ignore fs errors
  }

  const exts = ['.js', '.ts', '.mjs', '.cjs', '.jsx', '.tsx'];
  for (const ext of exts) {
    const withExt = directPath + ext;
    try {
      if (fs.existsSync(withExt) && fs.statSync(withExt).isFile()) {
        return path.relative(projectFilesDir, withExt).replace(/\\/g, '/');
      }
    } catch {
      // Ignore
    }
  }

  for (const ext of exts) {
    const idxPath = path.join(directPath, 'index' + ext);
    try {
      if (fs.existsSync(idxPath) && fs.statSync(idxPath).isFile()) {
        return path.relative(projectFilesDir, idxPath).replace(/\\/g, '/');
      }
    } catch {
      // Ignore
    }
  }

  return null;
}

/**
 * Detects server entrypoints across manifests, code heuristics, and conventional naming.
 * Evidence-based and works on single-package, nested, and monorepo layouts.
 */
export function detectServerEntrypoints(
  projectFilesDir?: string,
  codeFileNodes?: Array<{ path: string; type?: string; label?: string }>
): ServerEntrypointCandidate[] {
  const candidates: ServerEntrypointCandidate[] = [];
  const seenPaths = new Set<string>();

  function addCandidate(
    relPath: string,
    reason: string,
    confidence: 'Detected' | 'Likely',
    score: number
  ) {
    const normalized = relPath.replace(/\\/g, '/').replace(/^\.\//, '');
    if (seenPaths.has(normalized)) {
      const existing = candidates.find((c) => c.path === normalized);
      if (existing && score > existing.score) {
        existing.score = score;
        existing.reason = reason;
        existing.confidence = confidence;
      }
      return;
    }
    seenPaths.add(normalized);
    candidates.push({
      path: normalized,
      role: 'server',
      confidence,
      reason,
      score,
    });
  }

  const effectiveDir = resolveProjectFilesRoot(projectFilesDir);

  if (effectiveDir && fs.existsSync(effectiveDir)) {
    // 1. Scan package.json manifests up to depth 3
    function scanManifests(dir: string, depth = 0) {
      if (depth > 3) return;
      try {
        const entries = fs.readdirSync(dir);
        for (const e of entries) {
          if (e === 'node_modules' || e === '.git' || e === 'dist' || e === 'build') continue;
          const full = path.join(dir, e);
          const stat = fs.statSync(full);
          if (stat.isDirectory()) {
            scanManifests(full, depth + 1);
          } else if (e === 'package.json') {
            try {
              const pkg = JSON.parse(fs.readFileSync(full, 'utf8'));
              const manifestRel = path.relative(effectiveDir!, full).replace(/\\/g, '/');
              const pkgDir = path.dirname(full);

              // Skip obvious client-only packages
              if (manifestRel.startsWith('client/') || manifestRel.startsWith('frontend/')) {
                continue;
              }

              // Check scripts (start, dev, serve, server)
              const scriptKeys = ['start', 'dev', 'serve', 'server'];
              for (const sKey of scriptKeys) {
                const scriptVal = pkg.scripts?.[sKey];
                if (typeof scriptVal === 'string') {
                  const match = scriptVal.match(
                    /(?:node|nodemon|ts-node|tsx)(?:\s+--[a-zA-Z0-9_\-./=]+)*\s+([a-zA-Z0-9_./-]+)/
                  );
                  if (match && match[1]) {
                    const resolved = resolveTargetFile(effectiveDir!, pkgDir, match[1]);
                    if (resolved && !isExcludedServerPath(resolved)) {
                      addCandidate(
                        resolved,
                        `${manifestRel}: scripts.${sKey} executes "${scriptVal}"`,
                        'Detected',
                        100
                      );
                    }
                  }
                }
              }

              // Check main
              if (pkg.main && typeof pkg.main === 'string') {
                const resolved = resolveTargetFile(effectiveDir!, pkgDir, pkg.main);
                if (resolved && !isExcludedServerPath(resolved)) {
                  addCandidate(
                    resolved,
                    `${manifestRel}: main property specifies server entrypoint`,
                    'Detected',
                    90
                  );
                }
              }
            } catch {
              // Ignore invalid JSON
            }
          }
        }
      } catch {
        // Ignore read errors
      }
    }
    scanManifests(effectiveDir);

    // 2. Scan code files up to depth 4 for CREATION evidence (express, fastify, Koa, createServer, .listen)
    function scanCodeFiles(dir: string, depth = 0) {
      if (depth > 4) return;
      try {
        const entries = fs.readdirSync(dir);
        for (const e of entries) {
          if (e === 'node_modules' || e === '.git' || e === 'dist' || e === 'build') continue;
          const full = path.join(dir, e);
          const stat = fs.statSync(full);
          if (stat.isDirectory()) {
            scanCodeFiles(full, depth + 1);
          } else if (/\.(js|ts|mjs|cjs)$/i.test(e)) {
            const relPath = path.relative(effectiveDir!, full).replace(/\\/g, '/');
            // Strict exclusion: never allow routes, models, controllers, configs, database helpers, tests, or client files
            if (isExcludedServerPath(relPath)) {
              continue;
            }

            try {
              const content = fs.readFileSync(full, 'utf8');
              const hasListen = /\.listen\s*\(/.test(content);
              const hasAppCreate =
                /(?:const|let|var)\s+[a-zA-Z0-9_]+\s*=\s*(?:express\s*\(\)|fastify\s*\(\)|new\s+Koa\s*\(\))/.test(
                  content
                );
              const hasCreateServer = /http\.createServer|https\.createServer/.test(content);

              if (hasListen || hasAppCreate || hasCreateServer) {
                addCandidate(
                  relPath,
                  `Backend service initialization file: ${relPath}`,
                  'Detected',
                  80
                );
              }
            } catch {
              // Ignore read errors
            }
          }
        }
      } catch {
        // Ignore read errors
      }
    }
    scanCodeFiles(effectiveDir);
  }

  // 3. Fallback from codeFileNodes ONLY when no server candidates were discovered on disk
  if (candidates.length === 0 && codeFileNodes && codeFileNodes.length > 0) {
    for (const node of codeFileNodes) {
      const p = node.path.replace(/\\/g, '/');
      if (isExcludedServerPath(p)) {
        continue;
      }

      if (
        /(^|\/)(server|app)\.(js|ts|mjs|cjs)$/i.test(p) &&
        (p.startsWith('server/') ||
          p.startsWith('backend/') ||
          p.startsWith('Backend/') ||
          !p.includes('/') ||
          node.type === 'backend')
      ) {
        addCandidate(p, `Backend service initialization file: ${p}`, 'Likely', 40);
      }
    }
  }

  // Sort by score desc, then path depth asc, then path alphabetically
  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const depthA = a.path.split('/').length;
    const depthB = b.path.split('/').length;
    if (depthA !== depthB) return depthA - depthB;
    return a.path.localeCompare(b.path);
  });

  return candidates;
}
