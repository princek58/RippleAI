import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { CheckContext, CheckFinding } from './types.js';

const ENTRY_PATTERN = /^(index|main|server|app)\.[a-z0-9]+$/i;
const PARSEABLE_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.py']);

export const BUILD_TOOLING_CONFIG_PATTERNS = [
  /\.config\.[a-z0-9]+$/i,
  /\.preset\.[a-z0-9]+$/i,
  /^vite\.config\.[a-z0-9]+$/i,
  /^tailwind\.[a-z0-9.]+/i,
  /^postcss\.[a-z0-9.]+/i,
  /^webpack\.[a-z0-9.]+/i,
  /^rollup\.config\.[a-z0-9.]+/i,
  /^\.eslintrc(\.[a-z0-9]+)?$/i,
  /^eslint\.config\.[a-z0-9]+$/i,
  /^jest\.[a-z0-9.]+/i,
  /^babel\.config\.[a-z0-9.]+/i,
  /^\.babelrc(\.[a-z0-9]+)?$/i,
  /^prettier\.config\.[a-z0-9.]+/i,
  /^\.prettierrc(\.[a-z0-9]+)?$/i,
  /^tsconfig(\.[a-z0-9]+)?\.json$/i,
  /^turbo\.[a-z0-9.]+/i,
];

export function isBuildConfigOrTooling(filePath: string): boolean {
  const base = path.posix.basename(filePath);
  return BUILD_TOOLING_CONFIG_PATTERNS.some((pattern) => pattern.test(base));
}

export function isAmbientDeclaration(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  return lower.endsWith('.d.ts') || lower.endsWith('.d.mts') || lower.endsWith('.d.cts');
}

function isParseableSource(filePath: string): boolean {
  const dotIdx = filePath.lastIndexOf('.');
  if (dotIdx === -1) return false;
  const ext = filePath.slice(dotIdx).toLowerCase();
  return PARSEABLE_EXTENSIONS.has(ext);
}

/**
 * Checks for source files that have zero incoming import, call, or test edges.
 * Excludes entry points, config files, test files, build tooling, ambient declaration files,
 * sibling files in dynamic ORM loader directories, and non-parseable assets.
 */
export function checkIsolatedFile(context: CheckContext): CheckFinding[] {
  const { projectId, scanId, nodes, edges, files } = context;

  // Build incoming edge counts for each node (imports, calls, tests)
  // Only resolved edges from a DIFFERENT node count (self-edges and unresolved edges do not count)
  const incomingCount = new Map<string, number>();
  for (const edge of edges) {
    if (
      ['imports', 'calls', 'tests'].includes(edge.relation) &&
      edge.source_id !== edge.target_id &&
      edge.status === 'resolved'
    ) {
      incomingCount.set(edge.target_id, (incomingCount.get(edge.target_id) || 0) + 1);
    }
  }

  // Identify directories with dynamic ORM/module loaders (e.g. index.js / index.ts using fs.readdirSync)
  const dynamicLoaderDirs = new Set<string>();
  if (Array.isArray(files)) {
    for (const file of files) {
      const normPath = (file.path || '').replace(/\\/g, '/');
      const base = path.posix.basename(normPath);
      if (/^index\.(js|ts|cjs|mjs)$/i.test(base)) {
        let content = file.content;
        if (!content && file.fullPath) {
          try {
            content = fs.readFileSync(file.fullPath, 'utf-8');
          } catch {}
        }
        if (content && /(readdirSync|fs\.readdir)/i.test(content)) {
          dynamicLoaderDirs.add(path.posix.dirname(normPath));
        }
      }
    }
  }

  const hasDjangoIndicator =
    Array.isArray(files) &&
    files.some((f) => {
      const b = path.posix.basename((f.path || '').replace(/\\/g, '/')).toLowerCase();
      return b === 'manage.py' || b === 'settings.py';
    });

  // Declared entrypoints from config/deployment files (.flaskenv, .env, Procfile, Dockerfile, pyproject.toml)
  const declaredEntrypoints = new Set<string>();
  if (Array.isArray(files)) {
    for (const f of files) {
      const p = (f.path || '').replace(/\\/g, '/');
      const base = path.posix.basename(p);
      let content = f.content;
      if (!content && f.fullPath) {
        try {
          content = fs.readFileSync(f.fullPath, 'utf-8');
        } catch {}
      }
      if (!content) continue;

      if (base === '.flaskenv' || base === '.env' || base.endsWith('.env')) {
        for (const line of content.split('\n')) {
          const match = line.match(/^FLASK_APP\s*=\s*['"]?([a-zA-Z0-9_./\\-]+)['"]?/);
          if (match) {
            const raw = match[1].replace(/\\/g, '/');
            const targetBase = raw.includes(':') ? raw.split(':')[0] : raw;
            declaredEntrypoints.add(targetBase);
            declaredEntrypoints.add(path.posix.basename(targetBase));
            if (!targetBase.endsWith('.py')) {
              declaredEntrypoints.add(`${targetBase}.py`);
            }
          }
        }
      }

      if (base === 'Procfile' || base.startsWith('Procfile.')) {
        for (const line of content.split('\n')) {
          const pyMatch = line.match(/python\s+([a-zA-Z0-9_./\\-]+\.py)/);
          if (pyMatch) {
            declaredEntrypoints.add(pyMatch[1]);
            declaredEntrypoints.add(path.posix.basename(pyMatch[1]));
          }
          const gunMatch = line.match(/gunicorn\s+([a-zA-Z0-9_./\\-]+):/);
          if (gunMatch) {
            const mod = gunMatch[1];
            declaredEntrypoints.add(`${mod}.py`);
            declaredEntrypoints.add(mod);
          }
        }
      }

      if (base === 'Dockerfile' || base.startsWith('Dockerfile.')) {
        const pyMatches = content.matchAll(/["']([a-zA-Z0-9_./\\-]+\.py)["']/g);
        for (const m of pyMatches) {
          declaredEntrypoints.add(m[1]);
          declaredEntrypoints.add(path.posix.basename(m[1]));
        }
      }

      if (base === 'pyproject.toml') {
        const inScripts = content.includes('[project.scripts]') || content.includes('[tool.poetry.scripts]');
        if (inScripts) {
          const scriptMatches = content.matchAll(/=\s*["']([a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)+):/g);
          for (const sm of scriptMatches) {
            const modParts = sm[1].split('.');
            const scriptPy = modParts.join('/') + '.py';
            declaredEntrypoints.add(scriptPy);
            declaredEntrypoints.add(path.posix.basename(scriptPy));
          }
        }
      }
    }
  }

  // Dotted string literal references scan (conservative)
  // Recorded as incoming reference inside isolated_file check only
  if (Array.isArray(files)) {
    const pythonFiles = files.filter((f) => (f.path || '').endsWith('.py'));
    const nodeByNormPath = new Map<string, typeof nodes[0]>();
    for (const n of nodes) {
      if (n.path) {
        nodeByNormPath.set(n.path.replace(/\\/g, '/'), n);
      }
    }

    const dottedRegex = /['"]([a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)+)['"]/g;
    const fStringPrefixRegex = /f['"]([a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)*\.)\{/g;

    for (const pf of pythonFiles) {
      let content = pf.content;
      if (!content && pf.fullPath) {
        try {
          content = fs.readFileSync(pf.fullPath, 'utf-8');
        } catch {}
      }
      if (!content) continue;

      const candidates: string[] = [];
      let m: RegExpExecArray | null;
      while ((m = dottedRegex.exec(content)) !== null) {
        candidates.push(m[1]);
      }
      while ((m = fStringPrefixRegex.exec(content)) !== null) {
        candidates.push(m[1].slice(0, -1));
      }

      for (const dotted of candidates) {
        const parts = dotted.split('.');
        const directPath = parts.join('/');
        const strippedPath = parts.length > 1 ? parts.slice(0, -1).join('/') : '';

        for (const [nPath, targetNode] of nodeByNormPath.entries()) {
          const isDirect = nPath.endsWith(`/${directPath}.py`) || nPath === `${directPath}.py` ||
                           nPath.endsWith(`/${directPath}/__init__.py`) || nPath === `${directPath}/__init__.py`;
          const isStripped = strippedPath ? (nPath.endsWith(`/${strippedPath}.py`) || nPath === `${strippedPath}.py` ||
                             nPath.endsWith(`/${strippedPath}/__init__.py`) || nPath === `${strippedPath}/__init__.py`) : false;

          if (isDirect || isStripped) {
            incomingCount.set(targetNode.id, (incomingCount.get(targetNode.id) || 0) + 1);
          }
        }
      }
    }
  }

  const findings: CheckFinding[] = [];

  for (const node of nodes) {
    // Only file nodes (level 3) of code types
    if (node.level !== 3) continue;
    if (node.type !== 'frontend' && node.type !== 'backend' && node.type !== 'database') {
      continue;
    }

    const normPath = (node.path || node.label || '').replace(/\\/g, '/');
    const baseName = path.posix.basename(normPath);
    const nodeDir = path.posix.dirname(normPath);
    const isPython = node.language === 'Python' || normPath.endsWith('.py');

    if (isPython) {
      // Declared entrypoints from .flaskenv, .env, Procfile, Dockerfile, pyproject.toml
      if (
        declaredEntrypoints.has(baseName) ||
        declaredEntrypoints.has(normPath) ||
        declaredEntrypoints.has(normPath.replace(/\.py$/, '')) ||
        declaredEntrypoints.has(baseName.replace(/\.py$/, ''))
      ) {
        continue;
      }

      // Python entrypoints
      if (
        baseName === 'manage.py' ||
        baseName === 'wsgi.py' ||
        baseName === 'asgi.py' ||
        baseName === '__main__.py' ||
        baseName === 'main.py' ||
        baseName === 'app.py' ||
        baseName === 'run.py' ||
        baseName === 'cli.py'
      ) {
        continue;
      }

      // Package inits, setup, conftest, conf.py
      if (
        baseName === '__init__.py' ||
        baseName === 'setup.py' ||
        baseName === 'conftest.py' ||
        baseName === 'conf.py'
      ) {
        continue;
      }

      // Standalone examples directory or migration revisions
      if (
        normPath.startsWith('examples/') ||
        normPath.includes('/examples/') ||
        normPath.startsWith('migrations/') ||
        normPath.includes('/migrations/')
      ) {
        continue;
      }

      // Python test files
      if (baseName.startsWith('test_') || baseName.endsWith('_test.py') || normPath.includes('/tests/') || normPath.includes('/test/')) {
        continue;
      }

      // if __name__ == "__main__"
      const fObj = Array.isArray(files)
        ? files.find((f) => (f.path || '').replace(/\\/g, '/') === normPath)
        : null;
      let content = fObj?.content;
      if (!content && fObj?.fullPath) {
        try {
          content = fs.readFileSync(fObj.fullPath, 'utf-8');
        } catch {}
      }
      if (content && /if\s+__name__\s*==\s*['"]__main__['"]/.test(content)) {
        continue;
      }

      // Django conventions
      if (hasDjangoIndicator) {
        if (
          baseName === 'settings.py' ||
          baseName === 'urls.py' ||
          baseName === 'apps.py' ||
          baseName === 'admin.py' ||
          baseName === 'models.py' ||
          normPath.includes('/migrations/')
        ) {
          continue;
        }
      }
    }

    // 1. Exclude entry-like files (index.*, main.*, server.*, app.*, App.*)
    if (ENTRY_PATTERN.test(baseName)) {
      continue;
    }

    // 2. Exclude test files, test suites, and test runners
    if (
      /\.(test|spec)\.[a-z0-9]+$/i.test(normPath) ||
      normPath.startsWith('test/') ||
      normPath.includes('/test/') ||
      normPath.startsWith('tests/') ||
      normPath.includes('/tests/') ||
      normPath.includes('__tests__') ||
      normPath.startsWith('e2e/') ||
      normPath.includes('/e2e/') ||
      /(setupTests|global-setup|global-teardown|test-setup)\.[a-z0-9]+$/i.test(baseName)
    ) {
      continue;
    }

    // 2b. Exclude database migrations, seeders, and seed scripts
    if (
      normPath.startsWith('migrations/') ||
      normPath.includes('/migrations/') ||
      normPath.startsWith('seeders/') ||
      normPath.includes('/seeders/') ||
      /^seed\.[a-z0-9]+$/i.test(baseName) ||
      normPath.includes('/prisma/seed')
    ) {
      continue;
    }

    // 2c. Exclude examples, documentation code, and static public assets
    if (
      normPath.startsWith('examples/') ||
      normPath.includes('/examples/') ||
      normPath.startsWith('docs/') ||
      normPath.includes('/docs/') ||
      normPath.startsWith('public/') ||
      normPath.includes('/public/')
    ) {
      continue;
    }

    // 3. Exclude config files and build/tooling configuration files
    if (
      normPath.includes('/config/') ||
      normPath.endsWith('.json') ||
      normPath.endsWith('.yaml') ||
      normPath.endsWith('.yml') ||
      normPath.includes('.env') ||
      isBuildConfigOrTooling(baseName)
    ) {
      continue;
    }

    // 4. Exclude TypeScript ambient declaration files (*.d.ts)
    if (isAmbientDeclaration(normPath)) {
      continue;
    }

    // 5. Exclude sibling files in directories using dynamic directory scanning (e.g. Sequelize models)
    if (dynamicLoaderDirs.has(nodeDir)) {
      continue;
    }

    // 6. Exclude non-parseable files
    if (!isParseableSource(normPath)) {
      continue;
    }

    // Check incoming edges
    const incoming = incomingCount.get(node.id) || 0;
    if (incoming === 0) {
      findings.push({
        id: crypto.randomUUID(),
        project_id: projectId,
        scan_id: scanId,
        rule_id: 'isolated_file',
        title: `Isolated file "${baseName}" is never imported or tested`,
        summary: `The file "${node.path}" has no incoming imports, calls, or test references in the project graph.`,
        severity: 'low',
        confidence: 'hypothesis',
        verification: 'not_tested',
        evidence_json: JSON.stringify([
          {
            file: node.path,
            line_start: 1,
            line_end: 1,
          },
        ]),
        node_ids_json: JSON.stringify([node.id]),
        likely_cause: 'Dead code left after a refactor, an abandoned module, or an unreferenced utility file.',
        not_confirmed: 'It may be loaded dynamically, by a framework, or by a build tool.',
        created_at: new Date().toISOString(),
      });
    }
  }

  return findings;
}
