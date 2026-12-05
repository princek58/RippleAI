/**
 * backend/src/analysis/extractors/importCollector.ts
 *
 * Normalizes and collects imported package names across JavaScript and TypeScript files.
 * Correctly handles scoped packages (@scope/pkg), subpaths (pkg/sub -> pkg),
 * node: protocol prefixes, and Node.js built-in module exclusions.
 */

import type { ScannedFile } from '../scanner/types.js';

export const NODE_BUILTIN_MODULES = new Set([
  'assert',
  'assert/strict',
  'async_hooks',
  'buffer',
  'child_process',
  'cluster',
  'console',
  'constants',
  'crypto',
  'dgram',
  'diagnostics_channel',
  'dns',
  'dns/promises',
  'domain',
  'events',
  'fs',
  'fs/promises',
  'http',
  'http2',
  'https',
  'inspector',
  'inspector/promises',
  'module',
  'net',
  'os',
  'path',
  'path/posix',
  'path/win32',
  'perf_hooks',
  'process',
  'punycode',
  'querystring',
  'readline',
  'readline/promises',
  'repl',
  'stream',
  'stream/consumers',
  'stream/promises',
  'stream/web',
  'string_decoder',
  'test',
  'timers',
  'timers/promises',
  'tls',
  'trace_events',
  'tty',
  'url',
  'util',
  'util/types',
  'v8',
  'vm',
  'wasi',
  'worker_threads',
  'zlib',
]);

export interface NormalizedImport {
  rawSpecifier: string;
  packageName: string | null;
  isBuiltin: boolean;
  isRelativeOrAlias: boolean;
  line: number;
}

/**
 * Normalizes an import specifier to its root package name.
 * Returns packageName = null if specifier is relative, alias, or Node builtin.
 */
export function normalizeJsPackageName(specifier: string): {
  packageName: string | null;
  isBuiltin: boolean;
  isRelativeOrAlias: boolean;
} {
  const trimmed = specifier.trim();
  if (!trimmed) {
    return { packageName: null, isBuiltin: false, isRelativeOrAlias: false };
  }

  // 1. Explicit node: prefix
  if (trimmed.startsWith('node:')) {
    const withoutPrefix = trimmed.slice(5);
    const base = withoutPrefix.startsWith('@') ? withoutPrefix.split('/').slice(0, 2).join('/') : withoutPrefix.split('/')[0];
    return { packageName: base, isBuiltin: true, isRelativeOrAlias: false };
  }

  // 2. Relative paths and path aliases
  if (
    trimmed.startsWith('.') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('\\') ||
    trimmed.startsWith('~') ||
    trimmed.startsWith('@/') ||
    trimmed.startsWith('#')
  ) {
    return { packageName: null, isBuiltin: false, isRelativeOrAlias: true };
  }

  let pkg = trimmed;

  // 3. Scoped package: @scope/pkg/subpath -> @scope/pkg
  if (trimmed.startsWith('@')) {
    const parts = trimmed.split('/');
    if (parts.length >= 2) {
      pkg = `${parts[0]}/${parts[1]}`;
    }
  } else {
    // 4. Standard package: lodash/get -> lodash
    const parts = trimmed.split('/');
    pkg = parts[0];
  }

  const isBuiltin = NODE_BUILTIN_MODULES.has(trimmed) || NODE_BUILTIN_MODULES.has(pkg);
  return { packageName: pkg, isBuiltin, isRelativeOrAlias: false };
}

/**
 * Extracts import and require statements from a JS/TS source file.
 */
export function extractImportsFromContent(content: string): Array<{ specifier: string; line: number }> {
  const results: Array<{ specifier: string; line: number }> = [];
  if (!content) return results;

  const lines = content.split(/\r?\n/);
  let multiBuffer = '';
  let multiStart = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;
    const trimmed = line.trim();

    // Skip commented lines
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) {
      continue;
    }

    if (multiBuffer) {
      multiBuffer += ' ' + trimmed;
      const m = multiBuffer.match(/\bfrom\s+['"]([^'"]+)['"]/);
      if (m) {
        results.push({ specifier: m[1], line: multiStart });
        multiBuffer = '';
        continue;
      }
      if (trimmed.includes(';') || trimmed.includes('=') || trimmed.startsWith('import ') || trimmed.startsWith('export ')) {
        multiBuffer = '';
      }
    }

    // Match static import ... from 'specifier' or import 'specifier'
    // Matches single or double quotes
    const importFromMatch = line.match(/(?:^|\s|;)import\s+(?:type\s+)?(?:[\s\S]*?from\s+)?['"]([^'"]+)['"]/);
    if (importFromMatch) {
      results.push({ specifier: importFromMatch[1], line: lineNum });
      continue;
    }

    // Match export ... from 'specifier'
    const exportFromMatch = line.match(/(?:^|\s|;)export\s+(?:[\s\S]*?from\s+)?['"]([^'"]+)['"]/);
    if (exportFromMatch) {
      results.push({ specifier: exportFromMatch[1], line: lineNum });
      continue;
    }

    // Start multi-line import or export statement (only import { or export {)
    if (
      (trimmed.startsWith('import ') || trimmed.startsWith('import{') || /^export\s+(?:type\s+)?\{/.test(trimmed)) &&
      !trimmed.includes('from') &&
      !trimmed.includes('require(') &&
      !trimmed.includes('=')
    ) {
      multiBuffer = trimmed;
      multiStart = lineNum;
    }

    // Match require('specifier')
    const requireMatches = line.matchAll(/require\s*\(\s*['"]([^'"]+)['"]\s*\)/g);
    for (const match of requireMatches) {
      results.push({ specifier: match[1], line: lineNum });
    }

    // Match dynamic import('specifier')
    const dynamicMatches = line.matchAll(/import\s*\(\s*['"]([^'"]+)['"]\s*\)/g);
    for (const match of dynamicMatches) {
      results.push({ specifier: match[1], line: lineNum });
    }
  }

  return results;
}

/**
 * Collects all normalized external package imports from a single ScannedFile.
 */
export function collectFileImports(file: ScannedFile): NormalizedImport[] {
  if (!file.content) return [];

  const rawImports = extractImportsFromContent(file.content);
  const out: NormalizedImport[] = [];

  for (const imp of rawImports) {
    const norm = normalizeJsPackageName(imp.specifier);
    out.push({
      rawSpecifier: imp.specifier,
      packageName: norm.packageName,
      isBuiltin: norm.isBuiltin,
      isRelativeOrAlias: norm.isRelativeOrAlias,
      line: imp.line,
    });
  }

  return out;
}
