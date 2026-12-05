import type { NodeType } from '../../types.js';

export interface ScannedFile {
  path: string; // Relative path, forward slashes
  fullPath: string; // Absolute path on disk
  size: number;
  language: string;
  sensitive: boolean;
  type: NodeType;
  module: string;
  content?: string; // Text content if read, undefined for sensitive/unreadable
}

export function determineNodeType(filePath: string): NodeType {
  const normalized = filePath.replace(/\\/g, '/').toLowerCase();

  // 1. Test files
  if (
    /\.(test|spec)\.[a-z0-9]+$/i.test(normalized) ||
    normalized.includes('__tests__') ||
    normalized.includes('/tests/') ||
    normalized.startsWith('tests/') ||
    /(^|\/)test_[^/]+\.py$/i.test(normalized) ||
    normalized.endsWith('_test.py')
  ) {
    return 'test';
  }

  // 2. Database models / schemas
  if (
    /\/models\//i.test(normalized) ||
    /(\/|^)(model|schema|database|db)\.[a-z0-9]+$/i.test(normalized)
  ) {
    return 'database';
  }

  // 3. Config files (.env*, package.json, config files)
  if (
    normalized.endsWith('.json') ||
    normalized.endsWith('.yaml') ||
    normalized.endsWith('.yml') ||
    normalized.endsWith('.env') ||
    normalized.includes('.env.') ||
    /\/config\//i.test(normalized) ||
    normalized === 'config.py' ||
    normalized.endsWith('/config.py') ||
    normalized === 'requirements.txt' ||
    normalized.endsWith('/requirements.txt') ||
    normalized.endsWith('.requirements.txt') ||
    normalized === 'pyproject.toml' ||
    normalized === 'pipfile' ||
    normalized === 'setup.py' ||
    normalized === 'setup.cfg'
  ) {
    return 'config';
  }

  // 4. Frontend files (jsx, tsx or under frontend/pages/components)
  if (
    normalized.endsWith('.tsx') ||
    normalized.endsWith('.jsx') ||
    /\/frontend\//i.test(normalized) ||
    /\/pages\//i.test(normalized) ||
    /\/components\//i.test(normalized)
  ) {
    return 'frontend';
  }

  // 5. Backend
  return 'backend';
}

export const ERP_MODULE_FEATURES = ['notices', 'marks', 'fees', 'login'] as const;
export const MAX_GENERIC_MODULES = 12;
const ERP_TRIGGER_THRESHOLD = 3;
export const ERP_MIN_COVERAGE = 0.25;
export const SHARED_MAX_RATIO = 0.60;

export function determineModuleName(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/');
  const lower = normalized.toLowerCase();

  for (const feature of ERP_MODULE_FEATURES) {
    const singular = feature.endsWith('s') ? feature.slice(0, -1) : feature;
    // Check if path contains feature word or prefix (e.g. notices, noticeService, NoticePage)
    const regex = new RegExp(`(^|[/._-])${singular}[a-z0-9_-]*`, 'i');
    if (regex.test(lower)) {
      return feature;
    }
  }

  return 'shared';
}

/** Returns true when at least one ERP keyword matches >= 3 files in the project. */
export function isErpModuleProject(filePaths: string[]): boolean {
  for (const feature of ERP_MODULE_FEATURES) {
    const singular = feature.endsWith('s') ? feature.slice(0, -1) : feature;
    const regex = new RegExp(`(^|[/._-])${singular}[a-z0-9_-]*`, 'i');
    let matchCount = 0;
    for (const filePath of filePaths) {
      const lower = filePath.replace(/\\/g, '/').toLowerCase();
      if (regex.test(lower)) {
        matchCount++;
        if (matchCount >= ERP_TRIGGER_THRESHOLD) {
          return true;
        }
      }
    }
  }
  return false;
}

/** Derives a 2-segment directory module (`topRoot/nextDir`) or `'shared'` for shallow paths. */
export function determineGenericDirectoryModule(filePath: string): string {
  const segments = filePath.replace(/\\/g, '/').split('/').filter(Boolean);
  if (segments.length <= 2) {
    return 'shared';
  }
  return `${segments[0]}/${segments[1]}`;
}

/** Caps unique module names to `maxModules` by folding smallest buckets into `'other'`. */
export function applyModuleCap(
  moduleByPath: Map<string, string>,
  maxModules = MAX_GENERIC_MODULES
): Map<string, string> {
  const counts = new Map<string, number>();
  for (const mod of moduleByPath.values()) {
    counts.set(mod, (counts.get(mod) || 0) + 1);
  }

  if (counts.size <= maxModules) {
    return new Map(moduleByPath);
  }

  const hasShared = counts.has('shared');
  const reserved = hasShared ? 2 : 1; // reserve slots for 'shared' (if present) and 'other'
  const keepLimit = Math.max(0, maxModules - reserved);

  const ranked = Array.from(counts.entries())
    .filter(([mod]) => mod !== 'shared' && mod !== 'other')
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  const keep = new Set(ranked.slice(0, keepLimit).map(([mod]) => mod));
  const capped = new Map<string, string>();
  for (const [filePath, mod] of moduleByPath.entries()) {
    capped.set(filePath, mod === 'shared' || keep.has(mod) ? mod : 'other');
  }
  return capped;
}

/**
 * Returns true when generic directory-based module naming should trigger:
 * ERP keyword coverage < 25% of files OR dominant 'shared' bucket > 60%.
 */
export function shouldUseGenericModules(filePaths: string[]): boolean {
  const total = filePaths.length;
  if (total === 0) return false;

  let erpMatched = 0;
  for (const filePath of filePaths) {
    if (determineModuleName(filePath) !== 'shared') {
      erpMatched++;
    }
  }
  const erpCoverage = erpMatched / total;
  const sharedRatio = (total - erpMatched) / total;
  return erpCoverage < ERP_MIN_COVERAGE || sharedRatio > SHARED_MAX_RATIO;
}

/** Assigns directory-based L2 modules to non-ERP projects when `genericEnabled` is true. */
export function assignProjectModules<T extends { path: string; module: string }>(
  files: T[],
  genericEnabled = true
): T[] {
  if (!genericEnabled || files.length === 0) {
    return files;
  }
  if (!shouldUseGenericModules(files.map((f) => f.path))) {
    return files;
  }

  const rawByPath = new Map<string, string>();
  for (const f of files) {
    rawByPath.set(f.path, determineGenericDirectoryModule(f.path));
  }
  const capped = applyModuleCap(rawByPath, MAX_GENERIC_MODULES);
  return files.map((f) => ({
    ...f,
    module: capped.get(f.path) || 'shared',
  }));
}
