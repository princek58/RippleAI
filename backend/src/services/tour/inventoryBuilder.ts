import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { config } from '../../config.js';
import {
  detectServerEntrypoints,
  resolveProjectFilesRoot,
} from './entrypointDetector.js';
import type {
  Confidence,
  Node,
  Edge,
  TourEntrypointItem,
  TourFrameworkItem,
  TourInventory,
  TourLanguageItem,
  TourLibraryCategory,
  TourLibraryItem,
  TourScriptItem,
} from '../../types.js';
import { ProjectFilesMissingError } from './errors.js';

export interface BuildTourInventoryParams {
  projectId: string;
  projectFilesDir?: string;
  nodes: Node[];
  edges?: Edge[];
  languages?: string[];
}

// Explicit category lookup table for libraries
const LIBRARY_CATEGORY_MAP: Record<string, TourLibraryCategory> = {
  // Frontend
  react: 'frontend',
  'react-dom': 'frontend',
  'react-router-dom': 'frontend',
  vue: 'frontend',
  svelte: 'frontend',
  preact: 'frontend',
  'solid-js': 'frontend',
  angular: 'frontend',
  '@angular/core': 'frontend',
  next: 'frontend',
  nuxt: 'frontend',
  tailwind: 'frontend',
  tailwindcss: 'frontend',
  vite: 'frontend',
  '@vitejs/plugin-react': 'frontend',
  'lucide-react': 'frontend',
  'framer-motion': 'frontend',
  gsap: 'frontend',
  lenis: 'frontend',
  '@xyflow/react': 'frontend',

  // Backend
  express: 'backend',
  koa: 'backend',
  fastify: 'backend',
  nestjs: 'backend',
  '@nestjs/core': 'backend',
  hapi: 'backend',
  '@hapi/hapi': 'backend',
  cors: 'backend',
  multer: 'backend',
  'cookie-parser': 'backend',
  jsonwebtoken: 'backend',
  bcrypt: 'backend',
  dotenv: 'backend',
  helmet: 'backend',
  morgan: 'backend',
  zod: 'backend',
  yup: 'backend',
  joi: 'backend',

  // Database
  'better-sqlite3': 'database',
  sqlite3: 'database',
  sqlite: 'database',
  mongoose: 'database',
  sequelize: 'database',
  prisma: 'database',
  '@prisma/client': 'database',
  typeorm: 'database',
  pg: 'database',
  mysql: 'database',
  mysql2: 'database',
  ioredis: 'database',
  redis: 'database',
  mongodb: 'database',
  knex: 'database',

  // Testing
  vitest: 'testing',
  jest: 'testing',
  mocha: 'testing',
  chai: 'testing',
  supertest: 'testing',
  '@types/supertest': 'testing',
  playwright: 'testing',
  '@playwright/test': 'testing',
  cypress: 'testing',
  puppeteer: 'testing',
  '@testing-library/react': 'testing',
  '@testing-library/jest-dom': 'testing',
  '@types/jest': 'testing',
  sinon: 'testing',

  // Utility
  axios: 'utility',
};

function categoriseLibrary(name: string): TourLibraryCategory {
  const normalized = name.toLowerCase().trim();
  if (LIBRARY_CATEGORY_MAP[normalized]) {
    return LIBRARY_CATEGORY_MAP[normalized];
  }
  if (normalized.startsWith('react-') || normalized.startsWith('@types/react')) {
    return 'frontend';
  }
  if (normalized.startsWith('@types/jest') || normalized.startsWith('@types/mocha')) {
    return 'testing';
  }
  return 'utility';
}

interface ParsedManifest {
  relPath: string;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
  scripts: Record<string, string>;
  main?: string;
}

/**
 * Builds the deterministic Tour inventory from stored scan nodes and package.json files.
 * Adheres strictly to the master spec:
 * - Read-only static inspection ("read, not run")
 * - Computed language percentages summing to 100 +- 0.1
 * - Evidence attached to every item
 * - Zero unhandled crashes on missing or invalid package.json
 */
export function buildTourInventoryFromData(params: BuildTourInventoryParams): TourInventory {
  const { projectId, nodes, edges = [], languages: projectLanguages = [] } = params;
  const rawProjectFilesDir =
    params.projectFilesDir || path.resolve(config.storagePath, projectId, 'files');

  // Guard: project folder must exist on disk
  if (!fs.existsSync(rawProjectFilesDir)) {
    throw new ProjectFilesMissingError();
  }

  const projectFilesDir = resolveProjectFilesRoot(rawProjectFilesDir) || rawProjectFilesDir;

  // 1. Discover package.json files (root and 1 level of subfolders)
  const candidatePkgPaths: { relPath: string; fullPath: string }[] = [];
  const rootPkg = path.join(projectFilesDir, 'package.json');
  if (fs.existsSync(rootPkg)) {
    candidatePkgPaths.push({ relPath: 'package.json', fullPath: rootPkg });
  }

  try {
    const rootEntries = fs.readdirSync(projectFilesDir, { withFileTypes: true });
    for (const entry of rootEntries) {
      if (entry.isDirectory()) {
        const subPkg = path.join(projectFilesDir, entry.name, 'package.json');
        if (fs.existsSync(subPkg)) {
          candidatePkgPaths.push({
            relPath: path.posix.join(entry.name, 'package.json'),
            fullPath: subPkg,
          });
        }
      }
    }
  } catch {
    // Continue if directory inspection encounters filesystem errors
  }

  const notesList: string[] = [];
  const manifests: ParsedManifest[] = [];

  if (candidatePkgPaths.length === 0) {
    notesList.push('No package.json found in project; dependency list derived from code inspection only.');
  } else {
    for (const pkgItem of candidatePkgPaths) {
      try {
        const rawContent = fs.readFileSync(pkgItem.fullPath, 'utf-8');
        const parsed = JSON.parse(rawContent);
        manifests.push({
          relPath: pkgItem.relPath,
          dependencies: typeof parsed.dependencies === 'object' && parsed.dependencies !== null ? parsed.dependencies : {},
          devDependencies: typeof parsed.devDependencies === 'object' && parsed.devDependencies !== null ? parsed.devDependencies : {},
          scripts: typeof parsed.scripts === 'object' && parsed.scripts !== null ? parsed.scripts : {},
          main: typeof parsed.main === 'string' ? parsed.main : undefined,
        });
      } catch {
        notesList.push(`Invalid JSON encountered in ${pkgItem.relPath}; skipped.`);
      }
    }
  }

  // 2. Languages computation from stored node data
  // Include real code files: level === 3, excluding API nodes, synthetic env nodes, and config/environment files
  const configFiles: string[] = [];
  const codeFileNodes: Node[] = [];

  for (const n of nodes) {
    if (
      n.level !== 3 ||
      n.type === 'api' ||
      n.label.startsWith('env:') ||
      !n.path ||
      n.path.startsWith('env:')
    ) {
      continue;
    }

    const isEnvOrConfig =
      n.type === 'config' ||
      n.language === 'Environment' ||
      /(^|\/)\.env(\.|$)/i.test(n.path);

    if (isEnvOrConfig) {
      configFiles.push(n.path);
    } else {
      codeFileNodes.push(n);
    }
  }

  const totalFiles = codeFileNodes.length;
  const languageCounts = new Map<string, number>();

  for (const fn of codeFileNodes) {
    const lang = (fn.language || '').trim() || 'Unknown';
    languageCounts.set(lang, (languageCounts.get(lang) || 0) + 1);
  }

  const languages: TourLanguageItem[] = [];
  if (totalFiles > 0) {
    const sortedLangs = Array.from(languageCounts.entries()).sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0])
    );

    let runningSum = 0;
    for (let i = 0; i < sortedLangs.length; i++) {
      const [langName, count] = sortedLangs[i];
      let pct = Number(((count / totalFiles) * 100).toFixed(1));
      runningSum += pct;
      languages.push({
        name: langName,
        fileCount: count,
        percentage: pct,
      });
    }

    // Ensure sum of percentages is exactly 100.0 (or within 100.0 +- 0.1)
    const diff = Number((100.0 - runningSum).toFixed(1));
    if (diff !== 0 && languages.length > 0) {
      languages[0].percentage = Number((languages[0].percentage + diff).toFixed(1));
    }
  }

  // 3. Libraries and Scripts from package.json files
  const libraryMap = new Map<string, TourLibraryItem>();
  const scriptsList: TourScriptItem[] = [];
  const allDependencyNames = new Set<string>();

  for (const m of manifests) {
    // Merge dependencies
    const allDeps = { ...m.devDependencies, ...m.dependencies };
    for (const [depName, version] of Object.entries(allDeps)) {
      allDependencyNames.add(depName.toLowerCase());
      if (!libraryMap.has(depName)) {
        libraryMap.set(depName, {
          name: depName,
          category: categoriseLibrary(depName),
          version: typeof version === 'string' ? version : undefined,
        });
      }
    }

    // Scripts
    for (const [scriptName, cmd] of Object.entries(m.scripts)) {
      if (typeof cmd === 'string') {
        scriptsList.push({
          name: scriptName,
          command: cmd,
        });
      }
    }
  }

  const libraries = Array.from(libraryMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  // 4. Framework Detection (BOTH dependency AND code signal -> Detected; ONE signal -> Likely; NEITHER -> omitted)
  const frameworks: TourFrameworkItem[] = [];

  const getMissingDepEvidence = (codePath: string) => {
    if (manifests.length === 0) {
      return `${codePath}: found in code; no package.json in project`;
    }
    return `${codePath} (dependency entry omitted in package.json)`;
  };

  // Check Express
  const hasExpressDep = allDependencyNames.has('express');
  const expressCodeSignal =
    nodes.some((n) => n.type === 'api') ||
    edges.some((e) => e.relation === 'serves') ||
    codeFileNodes.some(
      (n) =>
        n.path.includes('server.') ||
        n.path.includes('routes/') ||
        (n.meta_json && n.meta_json.includes('"express"'))
    );

  if (hasExpressDep && expressCodeSignal) {
    const apiEvidence = nodes.find((n) => n.type === 'api');
    const routeEvidence = codeFileNodes.find((n) => n.path.includes('routes/'));
    const evLocation = routeEvidence?.path || apiEvidence?.label || 'backend/server.js';
    frameworks.push({
      name: 'Express',
      version: libraryMap.get('express')?.version,
      confidence: 'Detected',
      evidence: `package.json dependency + code routes in ${evLocation}`,
    });
  } else if (hasExpressDep || expressCodeSignal) {
    const ev = hasExpressDep
      ? 'package.json dependency without confirmed route nodes'
      : getMissingDepEvidence(codeFileNodes.find((n) => n.path.includes('routes/') || n.path.includes('server.'))?.path || 'backend/server.js');
    frameworks.push({
      name: 'Express',
      version: libraryMap.get('express')?.version,
      confidence: 'Likely',
      evidence: ev,
    });
  }

  // Check React
  const hasReactDep = allDependencyNames.has('react') || allDependencyNames.has('react-dom');
  const reactCodeFile = codeFileNodes.find(
    (n) =>
      n.path.endsWith('.tsx') ||
      n.path.endsWith('.jsx') ||
      (n.language && (n.language.includes('TSX') || n.language.includes('JSX'))) ||
      (n.meta_json && n.meta_json.includes('"react"'))
  );
  const reactCodeSignal = Boolean(reactCodeFile);

  if (hasReactDep && reactCodeSignal) {
    frameworks.push({
      name: 'React',
      version: libraryMap.get('react')?.version,
      confidence: 'Detected',
      evidence: `package.json dependency + UI component in ${reactCodeFile!.path}`,
    });
  } else if (hasReactDep || reactCodeSignal) {
    const ev = hasReactDep
      ? 'package.json dependency without confirmed JSX/TSX component files'
      : getMissingDepEvidence(reactCodeFile!.path);
    frameworks.push({
      name: 'React',
      version: libraryMap.get('react')?.version,
      confidence: 'Likely',
      evidence: ev,
    });
  }

  // Check Vue
  const hasVueDep = allDependencyNames.has('vue');
  const vueCodeFile = codeFileNodes.find((n) => n.path.endsWith('.vue'));
  const vueCodeSignal = Boolean(vueCodeFile);

  if (hasVueDep && vueCodeSignal) {
    frameworks.push({
      name: 'Vue',
      version: libraryMap.get('vue')?.version,
      confidence: 'Detected',
      evidence: `package.json dependency + template component in ${vueCodeFile!.path}`,
    });
  } else if (hasVueDep || vueCodeSignal) {
    frameworks.push({
      name: 'Vue',
      version: libraryMap.get('vue')?.version,
      confidence: 'Likely',
      evidence: hasVueDep
        ? 'package.json dependency without confirmed .vue files'
        : getMissingDepEvidence(vueCodeFile!.path),
    });
  }

  // Check Vite
  const hasViteDep = allDependencyNames.has('vite');
  const viteConfigFile = codeFileNodes.find((n) => /vite\.config\.[a-z0-9]+$/i.test(n.path));
  if (hasViteDep && viteConfigFile) {
    frameworks.push({
      name: 'Vite',
      version: libraryMap.get('vite')?.version,
      confidence: 'Detected',
      evidence: `package.json dependency + configuration in ${viteConfigFile.path}`,
    });
  } else if (hasViteDep || viteConfigFile) {
    frameworks.push({
      name: 'Vite',
      version: libraryMap.get('vite')?.version,
      confidence: 'Likely',
      evidence: hasViteDep
        ? 'package.json dependency without confirmed vite.config file'
        : getMissingDepEvidence(viteConfigFile!.path),
    });
  }

  // 5. Entrypoints (server, client_root, config)
  const entrypoints: TourEntrypointItem[] = [];
  const seenEntrypointPaths = new Set<string>();

  const addEntrypoint = (
    entryPath: string,
    role: 'server' | 'client_root' | 'config',
    confidence: Confidence,
    evidence: string
  ) => {
    const normalized = entryPath.replace(/\\/g, '/');
    if (!seenEntrypointPaths.has(normalized)) {
      seenEntrypointPaths.add(normalized);
      entrypoints.push({
        path: normalized,
        role,
        confidence,
        evidence,
      });
    }
  };

  // Server entrypoints via evidence-based entrypoint detector
  const serverCandidates = detectServerEntrypoints(projectFilesDir, codeFileNodes);
  for (const candidate of serverCandidates) {
    addEntrypoint(
      candidate.path,
      candidate.role,
      candidate.confidence,
      candidate.reason
    );
  }

  // Client root entrypoints
  const htmlFile = codeFileNodes.find((n) => /(^|\/)index\.html$/i.test(n.path));
  if (htmlFile) {
    addEntrypoint(
      htmlFile.path,
      'client_root',
      'Detected',
      `Static HTML entry document: ${htmlFile.path}`
    );
  }

  const clientMain = codeFileNodes.find(
    (n) =>
      /(^|\/)(main|index|app)\.(tsx|jsx)$/i.test(n.path) &&
      (n.type === 'frontend' || n.path.includes('frontend/'))
  );
  if (clientMain) {
    addEntrypoint(
      clientMain.path,
      'client_root',
      'Detected',
      `Frontend component mount entry: ${clientMain.path}`
    );
  }

  // Config entrypoints (build manifests and configs only; .env belongs in configFiles)
  for (const m of manifests) {
    addEntrypoint(
      m.relPath,
      'config',
      'Detected',
      `Package manifest: ${m.relPath}`
    );
  }

  return {
    languages,
    frameworks,
    libraries,
    entrypoints,
    scripts: scriptsList,
    configFiles: configFiles.length > 0 ? configFiles : undefined,
    note: notesList.length > 0 ? notesList.join(' ') : undefined,
  };
}

/**
 * Convenience helper that queries SQLite for a given project and builds the Tour inventory.
 */
export function buildTourInventory(
  db: Database.Database,
  projectId: string,
  options?: { projectFilesDir?: string }
): TourInventory {
  const projectFilesDir =
    options?.projectFilesDir || path.resolve(config.storagePath, projectId, 'files');

  if (!fs.existsSync(projectFilesDir)) {
    throw new ProjectFilesMissingError();
  }

  const nodes = db
    .prepare('SELECT * FROM nodes WHERE project_id = ? ORDER BY path ASC')
    .all(projectId) as Node[];

  const edges = db
    .prepare('SELECT * FROM edges WHERE project_id = ?')
    .all(projectId) as Edge[];

  const projectRow = db
    .prepare('SELECT languages FROM projects WHERE id = ?')
    .get(projectId) as { languages?: string } | undefined;

  let languages: string[] = [];
  if (projectRow?.languages) {
    try {
      const parsed = JSON.parse(projectRow.languages);
      if (Array.isArray(parsed)) languages = parsed;
    } catch {}
  }

  return buildTourInventoryFromData({
    projectId,
    projectFilesDir,
    nodes,
    edges,
    languages,
  });
}
