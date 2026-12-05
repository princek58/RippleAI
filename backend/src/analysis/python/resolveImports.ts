/**
 * backend/src/analysis/python/resolveImports.ts
 * 
 * Pure Python import resolver.
 * Resolves relative imports, candidate source roots, standard library, and declared/undeclared external packages.
 */

import { isPythonStdlib } from './stdlibModules.js';
import type { ExtractedPythonImport } from './extractImports.js';

export interface PythonResolveContext {
  files: Set<string>; // project-relative posix paths of .py files and directories
  declaredDeps: Set<string>; // normalized names with -/_ and case folding
  roots: string[]; // candidate source roots in deterministic order
}

export interface PythonResolveResult {
  status: 'resolved' | 'stdlib' | 'external_declared' | 'external_undeclared' | 'unresolved' | 'possible';
  targetPath: string | null;
  symbolOnly: boolean;
  reason: string;
  implicitTargets?: string[];
  submoduleTargets?: string[];
}

export const KNOWN_IMPORT_ALIASES: Record<string, string> = {
  pil: 'pillow',
  yaml: 'pyyaml',
  cv2: 'opencv-python',
  sklearn: 'scikit-learn',
  bs4: 'beautifulsoup4',
  dotenv: 'python-dotenv',
  jwt: 'pyjwt',
  pydantic_settings: 'pydantic-settings',
  sentry_sdk: 'sentry-sdk',
  pwdlib: 'pwdlib',
  email_validator: 'email-validator',
  psycopg2: 'psycopg2-binary',
  markdown_it: 'markdown-it-py',
  requests_toolbelt: 'requests-toolbelt',
  elastic_transport: 'elastic-transport',
  flask_sqlalchemy: 'flask-sqlalchemy',
  flask_login: 'flask-login',
  flask_mail: 'flask-mail',
  flask_migrate: 'flask-migrate',
  flask_moment: 'flask-moment',
  flask_wtf: 'flask-wtf',
  flask_babel: 'flask-babel',
  flask_httpauth: 'flask-httpauth',
  flask_cors: 'flask-cors',
  dateutil: 'python-dateutil',
  serial: 'pyserial',
  magic: 'python-magic',
  websocket: 'websocket-client',
  jose: 'python-jose',
  slugify: 'python-slugify',
  telegram: 'python-telegram-bot',
  docx: 'python-docx',
  pptx: 'python-pptx',
  github: 'pygithub',
  git: 'gitpython',
  fitz: 'pymupdf',
  opengl: 'pyopengl',
  crypto: 'pycryptodome',
  cryptodome: 'pycryptodome',
  rest_framework: 'djangorestframework',
  corsheaders: 'django-cors-headers',
  taggit: 'django-taggit',
  filters: 'django-filter',
  crispy_forms: 'django-crispy-forms',
};

export function normalizePackageName(name: string): string {
  return name.trim().toLowerCase().replace(/[-_.]+/g, '-');
}

/**
 * Automatically detects candidate Python source roots from project-relative file paths.
 */
export function detectPythonRoots(files: Set<string>): string[] {
  const roots = new Set<string>();
  // Repo root is always candidate root
  roots.add('');

  for (const f of files) {
    const norm = f.replace(/\\/g, '/');
    if (norm.startsWith('src/')) roots.add('src');
    if (norm.startsWith('app/')) roots.add('app');

    // Directory containing manage.py (Django)
    if (norm.endsWith('/manage.py')) {
      const dir = norm.slice(0, norm.lastIndexOf('/'));
      if (dir) roots.add(dir);
    }

    // Top-level or nested directory containing app/ or src/
    if (norm.includes('/app/')) {
      const idx = norm.indexOf('/app/');
      const parent = norm.slice(0, idx);
      if (parent) {
        roots.add(parent);
        roots.add(`${parent}/app`);
      }
    }
    if (norm.includes('/src/')) {
      const idx = norm.indexOf('/src/');
      const parent = norm.slice(0, idx);
      if (parent) {
        roots.add(parent);
        roots.add(`${parent}/src`);
      }
    }

    // Directory containing setup.py or pyproject.toml
    if (norm.endsWith('/setup.py') || norm.endsWith('/pyproject.toml')) {
      const dir = norm.slice(0, norm.lastIndexOf('/'));
      if (dir) roots.add(dir);
    }
  }

  return Array.from(roots).sort((a, b) => {
    // Priority: 'src' > 'app' > subpaths ending in /src > subpaths ending in /app > other detected > root ''
    if (a === 'src') return -1;
    if (b === 'src') return 1;
    if (a === 'app') return -1;
    if (b === 'app') return 1;
    if (a.endsWith('/src') && !b.endsWith('/src')) return -1;
    if (b.endsWith('/src') && !a.endsWith('/src')) return 1;
    if (a.endsWith('/app') && !b.endsWith('/app')) return -1;
    if (b.endsWith('/app') && !a.endsWith('/app')) return 1;
    if (a === '') return 1;
    if (b === '') return -1;
    return a.localeCompare(b);
  });
}

/**
 * Resolves a single extracted Python import statement relative to fromFile and project context.
 */
export function resolvePythonImport(
  imp: ExtractedPythonImport,
  fromFile: string,
  ctx: PythonResolveContext
): PythonResolveResult {
  const normFrom = fromFile.replace(/\\/g, '/');
  const fromDir = normFrom.includes('/') ? normFrom.slice(0, normFrom.lastIndexOf('/')) : '';
  const isConditionalOrLazy = imp.conditional !== 'none' || imp.lazy || imp.typeCheckingOnly;

  // -------------------------------------------------------------------------
  // 1. Relative imports (imp.level > 0)
  // -------------------------------------------------------------------------
  if (imp.level > 0) {
    const segments = fromDir ? fromDir.split('/') : [];
    const stepsUp = imp.level - 1;

    // Check if level goes beyond project root
    if (stepsUp > segments.length) {
      return {
        status: 'unresolved',
        targetPath: null,
        symbolOnly: false,
        reason: `Relative import goes beyond project root (level ${imp.level} from ${fromFile})`,
      };
    }

    const baseDir = stepsUp === 0 ? fromDir : segments.slice(0, segments.length - stepsUp).join('/');
    const relModPath = imp.module ? imp.module.split('.').join('/') : '';
    const targetBasePath = baseDir && relModPath ? `${baseDir}/${relModPath}` : (baseDir || relModPath);

    // 1a. Direct submodule from imported name (e.g. from . import x where x.py exists)
    if (imp.kind === 'from' && imp.names.length > 0 && !imp.star) {
      const subTargets: string[] = [];
      for (const item of imp.names) {
        const subPathPy = targetBasePath ? `${targetBasePath}/${item.name}.py` : `${item.name}.py`;
        const subPathInit = targetBasePath ? `${targetBasePath}/${item.name}/__init__.py` : `${item.name}/__init__.py`;

        if (ctx.files.has(subPathPy)) {
          subTargets.push(subPathPy);
        } else if (ctx.files.has(subPathInit)) {
          subTargets.push(subPathInit);
        }
      }

      if (subTargets.length > 0) {
        return {
          status: 'resolved',
          targetPath: subTargets[0],
          submoduleTargets: subTargets,
          symbolOnly: false,
          reason: 'Resolved to relative submodule(s) .py',
        };
      }
    }

    // 1b. Target module file or package __init__.py
    const targetPy = targetBasePath ? `${targetBasePath}.py` : '';
    const targetInit = targetBasePath ? `${targetBasePath}/__init__.py` : '__init__.py';

    if (targetPy && ctx.files.has(targetPy)) {
      return {
        status: 'resolved',
        targetPath: targetPy,
        symbolOnly: imp.kind === 'from' && !imp.star,
        reason: 'Resolved to relative module .py',
      };
    }

    if (ctx.files.has(targetInit)) {
      return {
        status: 'resolved',
        targetPath: targetInit,
        symbolOnly: imp.kind === 'from' && !imp.star,
        reason: 'Resolved to relative package __init__.py',
      };
    }

    // 1c. Namespace package (directory without __init__.py but files beneath)
    if (targetBasePath) {
      const hasFilesBeneath = Array.from(ctx.files).some((f) => f.startsWith(`${targetBasePath}/`));
      if (hasFilesBeneath) {
        return {
          status: 'possible',
          targetPath: targetBasePath,
          symbolOnly: false,
          reason: 'Namespace package directory without __init__.py',
        };
      }
    }

    // 1d. Failed to resolve relative import
    if (isConditionalOrLazy) {
      return {
        status: 'possible',
        targetPath: null,
        symbolOnly: false,
        reason: 'Conditional, lazy, or try/except fallback relative import not resolved locally',
      };
    }

    return {
      status: 'unresolved',
      targetPath: null,
      symbolOnly: false,
      reason: `Relative import "${'.'.repeat(imp.level)}${imp.module}" target not found`,
    };
  }

  // -------------------------------------------------------------------------
  // 2. Absolute imports (imp.level === 0)
  // -------------------------------------------------------------------------

  // 2a. Python standard library check
  if (isPythonStdlib(imp.module)) {
    return {
      status: 'stdlib',
      targetPath: null,
      symbolOnly: false,
      reason: 'Python standard library module',
    };
  }

  // 2b. Local resolution across candidate roots
  const modPath = imp.module.split('.').join('/');
  const roots = ctx.roots && ctx.roots.length > 0 ? ctx.roots : [''];

  for (const root of roots) {
    const candidateBase = root ? `${root}/${modPath}` : modPath;

    // Check submodule resolution for `from pkg import name`
    if (imp.kind === 'from' && imp.names.length > 0 && !imp.star) {
      const subTargets: string[] = [];
      for (const item of imp.names) {
        const subPathPy = `${candidateBase}/${item.name}.py`;
        const subPathInit = `${candidateBase}/${item.name}/__init__.py`;

        if (ctx.files.has(subPathPy)) {
          subTargets.push(subPathPy);
        } else if (ctx.files.has(subPathInit)) {
          subTargets.push(subPathInit);
        }
      }

      if (subTargets.length > 0) {
        return {
          status: 'resolved',
          targetPath: subTargets[0],
          submoduleTargets: subTargets,
          symbolOnly: false,
          reason: `Resolved to local submodule(s) under root "${root}"`,
        };
      }
    }

    const candPy = `${candidateBase}.py`;
    const candInit = `${candidateBase}/__init__.py`;

    if (ctx.files.has(candPy)) {
      const implicit = collectImplicitTargets(candidateBase, root, ctx.files);
      return {
        status: 'resolved',
        targetPath: candPy,
        symbolOnly: imp.kind === 'from' && !imp.star,
        reason: `Resolved to local module under root "${root}"`,
        implicitTargets: implicit.length > 0 ? implicit : undefined,
      };
    }

    if (ctx.files.has(candInit)) {
      const implicit = collectImplicitTargets(candidateBase, root, ctx.files);
      return {
        status: 'resolved',
        targetPath: candInit,
        symbolOnly: imp.kind === 'from' && !imp.star,
        reason: `Resolved to local package __init__.py under root "${root}"`,
        implicitTargets: implicit.length > 0 ? implicit : undefined,
      };
    }

    // Namespace package check
    const hasFilesBeneath = Array.from(ctx.files).some((f) => f.startsWith(`${candidateBase}/`));
    if (hasFilesBeneath) {
      return {
        status: 'possible',
        targetPath: candidateBase,
        symbolOnly: false,
        reason: `Namespace package directory without __init__.py under root "${root}"`,
      };
    }
  }

  // 2c. Check if top-level package is local (submodule missing)
  const topLevel = imp.module.split('.')[0];
  const isTopLevelLocal = roots.some((root) => {
    const candDir = root ? `${root}/${topLevel}` : topLevel;
    const candPy = root ? `${root}/${topLevel}.py` : `${topLevel}.py`;
    return ctx.files.has(candPy) || Array.from(ctx.files).some((f) => f.startsWith(`${candDir}/`));
  });

  if (isTopLevelLocal) {
    if (isConditionalOrLazy) {
      return {
        status: 'possible',
        targetPath: null,
        symbolOnly: false,
        reason: 'Local package found but conditional/lazy submodule is not present on disk',
      };
    }
    return {
      status: 'unresolved',
      targetPath: null,
      symbolOnly: false,
      reason: `Local top-level package "${topLevel}" exists but submodule path "${imp.module}" was not found`,
    };
  }

  // 2d. External package dependency checking
  const normTop = normalizePackageName(topLevel);
  const aliasMatch = KNOWN_IMPORT_ALIASES[normTop] || null;

  let isDeclared = ctx.declaredDeps.has(normTop) || (aliasMatch && ctx.declaredDeps.has(aliasMatch));
  if (!isDeclared) {
    // Check bundling / companion relationships
    if (normTop === 'starlette' && ctx.declaredDeps.has('fastapi')) isDeclared = true;
    if (normTop === 'sqlalchemy' && (ctx.declaredDeps.has('sqlmodel') || ctx.declaredDeps.has('alembic'))) isDeclared = true;
  }

  if (isDeclared) {
    return {
      status: 'external_declared',
      targetPath: null,
      symbolOnly: false,
      reason: `External dependency "${topLevel}" is declared in project configuration`,
    };
  }

  if (isConditionalOrLazy) {
    return {
      status: 'possible',
      targetPath: null,
      symbolOnly: false,
      reason: `Conditional or lazy external import "${topLevel}" not found in declared dependencies`,
    };
  }

  return {
    status: 'external_undeclared',
    targetPath: null,
    symbolOnly: false,
    reason: `External package "${topLevel}" is not listed in requirements or project dependencies`,
  };
}

function collectImplicitTargets(candidateBase: string, root: string, files: Set<string>): string[] {
  const parts = candidateBase.split('/');
  const rootPartsCount = root ? root.split('/').length : 0;
  const implicit: string[] = [];

  for (let len = rootPartsCount + 1; len < parts.length; len++) {
    const sub = parts.slice(0, len).join('/');
    const initPath = `${sub}/__init__.py`;
    if (files.has(initPath)) {
      implicit.push(initPath);
    }
  }

  return implicit;
}

// ---------------------------------------------------------------------------
// Tolerant Parsers for Declared Dependencies
// ---------------------------------------------------------------------------

/**
 * Parses requirements.txt and similar requirement specifiers.
 */
export function parseRequirementsTxt(content: string): Set<string> {
  const deps = new Set<string>();
  const lines = content.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    // Skip options: -r, -i, --extra-index-url, etc.
    if (trimmed.startsWith('-') || trimmed.startsWith('--')) continue;

    // Remove comments
    const noComment = trimmed.split('#')[0].trim();
    // Remove environment markers: ; python_version >= '3.8'
    const spec = noComment.split(';')[0].trim();
    if (!spec) continue;

    // Extract package name before operators: ==, >=, <=, ~=, !=, <, >, ===, @, [
    const match = spec.match(/^([a-zA-Z0-9_.-]+)/);
    if (match) {
      deps.add(normalizePackageName(match[1]));
    }
  }

  return deps;
}

/**
 * Tolerant parser for pyproject.toml dependencies (PEP 621 and Poetry).
 */
export function parsePyprojectToml(content: string): Set<string> {
  const deps = new Set<string>();
  const lines = content.split(/\r?\n/);
  let currentSection = '';
  let inArrayKey: string | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      currentSection = trimmed.replace(/^\[+|\]+$/g, '').trim();
      inArrayKey = null;
      continue;
    }

    if (currentSection === 'tool.poetry.dependencies' || currentSection.startsWith('tool.poetry.group.')) {
      const kv = trimmed.match(/^([a-zA-Z0-9_.-]+)\s*=/);
      if (kv && kv[1].toLowerCase() !== 'python') {
        deps.add(normalizePackageName(kv[1]));
        continue;
      }
    }

    const arrayMatch = trimmed.match(/^([a-zA-Z0-9_.-]+)\s*=\s*\[(.*)/);
    if (arrayMatch) {
      const key = arrayMatch[1];
      const rest = arrayMatch[2];
      if (
        key === 'dependencies' ||
        key === 'optional-dependencies' ||
        currentSection === 'project.optional-dependencies' ||
        currentSection === 'project' ||
        currentSection === 'dependency-groups' ||
        currentSection.startsWith('dependency-groups.')
      ) {
        const items = rest.match(/["']([a-zA-Z0-9_.-]+)/g) || [];
        for (const it of items) {
          deps.add(normalizePackageName(it.replace(/['"]/g, '')));
        }
        const outsideQuotes = rest.replace(/"[^"]*"/g, '').replace(/'[^']*'/g, '');
        if (!outsideQuotes.includes(']')) {
          inArrayKey = key;
        }
        continue;
      }
    }

    if (inArrayKey) {
      const outsideQuotes = trimmed.replace(/"[^"]*"/g, '').replace(/'[^']*'/g, '');
      if (outsideQuotes.includes(']')) {
        const beforeBracket = trimmed.split(']')[0];
        const items = beforeBracket.match(/["']([a-zA-Z0-9_.-]+)/g) || [];
        for (const it of items) {
          deps.add(normalizePackageName(it.replace(/['"]/g, '')));
        }
        inArrayKey = null;
        continue;
      }

      const itemMatch = trimmed.match(/^["']([a-zA-Z0-9_.-]+)/);
      if (itemMatch) {
        deps.add(normalizePackageName(itemMatch[1]));
        continue;
      }
    }
  }

  return deps;
}

/**
 * Tolerant parser for setup.py install_requires list.
 */
export function parseSetupPy(content: string): Set<string> {
  const deps = new Set<string>();
  const match = content.match(/install_requires\s*=\s*\[([\s\S]*?)\]/);
  if (match) {
    const listBody = match[1];
    const items = listBody.match(/["']([a-zA-Z0-9_.-]+)/g) || [];
    for (const item of items) {
      const clean = item.replace(/['"]/g, '');
      const nameMatch = clean.match(/^([a-zA-Z0-9_.-]+)/);
      if (nameMatch) {
        deps.add(normalizePackageName(nameMatch[1]));
      }
    }
  }
  return deps;
}

/**
 * Tolerant parser for Pipfile [packages].
 */
export function parsePipfile(content: string): Set<string> {
  const deps = new Set<string>();
  const lines = content.split(/\r?\n/);
  let inPackages = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('#')) continue;

    if (trimmed === '[packages]' || trimmed === '[dev-packages]') {
      inPackages = true;
      continue;
    }
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      inPackages = false;
      continue;
    }

    if (inPackages) {
      const m = trimmed.match(/^([a-zA-Z0-9_.-]+)\s*=/);
      if (m) {
        deps.add(normalizePackageName(m[1]));
      }
    }
  }

  return deps;
}

/**
 * Parses all declared dependencies across known dependency manifest files.
 */
export function parseDeclaredDependencies(files: Map<string, string>): Set<string> {
  const deps = new Set<string>();
  for (const [filePath, content] of files) {
    const base = filePath.replace(/\\/g, '/').split('/').pop() || '';
    if (base === 'requirements.txt' || base.endsWith('.requirements.txt') || base.startsWith('requirements-') || base.endsWith('-requirements.txt')) {
      const parsed = parseRequirementsTxt(content);
      for (const d of parsed) deps.add(d);
    } else if (base === 'pyproject.toml') {
      const parsed = parsePyprojectToml(content);
      for (const d of parsed) deps.add(d);
    } else if (base === 'setup.py' || base === 'setup.cfg') {
      const parsed = parseSetupPy(content);
      for (const d of parsed) deps.add(d);
    } else if (base === 'Pipfile') {
      const parsed = parsePipfile(content);
      for (const d of parsed) deps.add(d);
    }
  }
  return deps;
}

