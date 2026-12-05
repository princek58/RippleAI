/**
 * backend/src/analysis/extractors/packageJson.ts
 *
 * Tolerant, zero-dependency parser for package.json files.
 * Extracts dependencies, devDependencies, peerDependencies, optionalDependencies,
 * scripts, engines, and workspaces along with accurate 1-based line numbers.
 */

export interface PackageJsonDep {
  version: string;
  line: number;
}

export interface ParsedPackageJson {
  dependencies: Record<string, PackageJsonDep>;
  devDependencies: Record<string, PackageJsonDep>;
  peerDependencies: Record<string, PackageJsonDep>;
  optionalDependencies: Record<string, PackageJsonDep>;
  scripts: Record<string, { command: string; line: number }>;
  engines?: Record<string, PackageJsonDep>;
  workspaces?: string[];
  hasEngines: boolean;
  scriptsLine?: number;
  enginesLine?: number;
  parseOk: boolean;
  rawContent: string;
}

/**
 * Strips comments and trailing commas to attempt recovery of malformed JSON.
 */
function cleanJsonString(raw: string): string {
  // Remove single-line comments // ...
  let cleaned = raw.replace(/\/\/[^\r\n]*/g, '');
  // Remove multi-line comments /* ... */
  cleaned = cleaned.replace(/\/\*[\s\S]*?\*\//g, '');
  // Remove trailing commas before } or ]
  cleaned = cleaned.replace(/,(\s*[}\]])/g, '$1');
  return cleaned;
}

/**
 * Scans source lines to locate 1-based line numbers for keys inside specific top-level sections.
 */
function extractSectionKeyLines(rawContent: string): {
  depLines: Record<string, Record<string, number>>;
  sectionLines: Record<string, number>;
} {
  const lines = rawContent.split(/\r?\n/);
  const depLines: Record<string, Record<string, number>> = {
    dependencies: {},
    devDependencies: {},
    peerDependencies: {},
    optionalDependencies: {},
    scripts: {},
    engines: {},
  };
  const sectionLines: Record<string, number> = {};

  let currentSection: string | null = null;
  let sectionBraceDepth = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;
    const trimmed = line.trim();

    // Check for section starts at depth 0
    if (!currentSection) {
      const secMatch = trimmed.match(/^"([a-zA-Z0-9_-]+)"\s*:\s*\{/);
      if (secMatch && depLines[secMatch[1]] !== undefined) {
        currentSection = secMatch[1];
        sectionLines[currentSection] = lineNum;
        sectionBraceDepth = 1;
        continue;
      }
      const secMatchNoBrace = trimmed.match(/^"([a-zA-Z0-9_-]+)"\s*:\s*$/);
      if (secMatchNoBrace && depLines[secMatchNoBrace[1]] !== undefined) {
        currentSection = secMatchNoBrace[1];
        sectionLines[currentSection] = lineNum;
        sectionBraceDepth = 0;
        continue;
      }
    } else {
      if (sectionBraceDepth === 0 && trimmed.startsWith('{')) {
        sectionBraceDepth = 1;
        continue;
      }

      // Count braces inside section
      for (const ch of trimmed) {
        if (ch === '{') sectionBraceDepth++;
        if (ch === '}') sectionBraceDepth--;
      }

      if (sectionBraceDepth <= 0) {
        currentSection = null;
        sectionBraceDepth = 0;
        continue;
      }

      // Extract key in current section: "key": "value" or "key": { ... }
      const keyMatch = trimmed.match(/^"([^"]+)"\s*:/);
      if (keyMatch) {
        const key = keyMatch[1];
        if (!depLines[currentSection][key]) {
          depLines[currentSection][key] = lineNum;
        }
      }
    }
  }

  return { depLines, sectionLines };
}

/**
 * Parses package.json content tolerantly without throwing.
 */
export function parsePackageJson(content: string): ParsedPackageJson {
  const result: ParsedPackageJson = {
    dependencies: {},
    devDependencies: {},
    peerDependencies: {},
    optionalDependencies: {},
    scripts: {},
    hasEngines: false,
    parseOk: false,
    rawContent: content,
  };

  if (!content || typeof content !== 'string') {
    return result;
  }

  let parsedObj: any = null;
  try {
    parsedObj = JSON.parse(content);
  } catch {
    try {
      parsedObj = JSON.parse(cleanJsonString(content));
    } catch {
      return result;
    }
  }

  if (!parsedObj || typeof parsedObj !== 'object' || Array.isArray(parsedObj)) {
    return result;
  }

  result.parseOk = true;

  const { depLines, sectionLines } = extractSectionKeyLines(content);

  // Helper to map object entries to Record<string, PackageJsonDep>
  function mapSection(
    source: any,
    sectionName: 'dependencies' | 'devDependencies' | 'peerDependencies' | 'optionalDependencies' | 'engines'
  ): Record<string, PackageJsonDep> {
    const out: Record<string, PackageJsonDep> = {};
    if (source && typeof source === 'object' && !Array.isArray(source)) {
      for (const [k, v] of Object.entries(source)) {
        out[k] = {
          version: typeof v === 'string' ? v : String(v ?? ''),
          line: depLines[sectionName]?.[k] ?? sectionLines[sectionName] ?? 1,
        };
      }
    }
    return out;
  }

  result.dependencies = mapSection(parsedObj.dependencies, 'dependencies');
  result.devDependencies = mapSection(parsedObj.devDependencies, 'devDependencies');
  result.peerDependencies = mapSection(parsedObj.peerDependencies, 'peerDependencies');
  result.optionalDependencies = mapSection(parsedObj.optionalDependencies, 'optionalDependencies');

  if (parsedObj.scripts && typeof parsedObj.scripts === 'object' && !Array.isArray(parsedObj.scripts)) {
    result.scriptsLine = sectionLines.scripts ?? 1;
    for (const [k, v] of Object.entries(parsedObj.scripts)) {
      result.scripts[k] = {
        command: typeof v === 'string' ? v : String(v ?? ''),
        line: depLines.scripts?.[k] ?? sectionLines.scripts ?? 1,
      };
    }
  }

  if (parsedObj.engines && typeof parsedObj.engines === 'object' && !Array.isArray(parsedObj.engines)) {
    result.engines = mapSection(parsedObj.engines, 'engines');
    result.enginesLine = sectionLines.engines ?? 1;
    result.hasEngines = Object.keys(result.engines).length > 0;
  }

  if (Array.isArray(parsedObj.workspaces)) {
    result.workspaces = parsedObj.workspaces.filter((w: any) => typeof w === 'string');
  } else if (parsedObj.workspaces && Array.isArray(parsedObj.workspaces.packages)) {
    result.workspaces = parsedObj.workspaces.packages.filter((w: any) => typeof w === 'string');
  }

  return result;
}
