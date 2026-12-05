/**
 * backend/src/services/docsgen/types.ts
 *
 * Types for automated, deterministic, offline documentation generation.
 */

export type DocKind = 'readme' | 'api' | 'env';
export type DocLang = 'en' | 'hi';

export interface DocSection {
  id: string;
  title: string;
  content: string;
}

export interface DocStats {
  fileCount: number;
  routeCount: number;
  envVarCount: number;
  findingCount: number;
}

export interface GeneratedDocResult {
  kind: DocKind;
  lang: DocLang;
  markdown: string;
  sections: DocSection[];
  stats: DocStats;
}

export interface ExtractedRouteDoc {
  method: string;
  path: string;
  handlerFile: string;
  handlerLine: number;
  matchedFrontendCalls: number;
  callingComponents: string[];
}

export interface ExtractedEnvDoc {
  name: string;
  readLocations: Array<{ file: string; line: number }>;
  inTemplate: boolean;
}

export interface ProjectDocsData {
  projectName: string;
  languages: string[];
  scanNumber: number;
  scanDate: string;
  totalFiles: number;
  modules: Array<{ name: string; fileCount: number; description: string }>;
  routes: ExtractedRouteDoc[];
  envVars: ExtractedEnvDoc[];
  manifestCommands: Array<{ name: string; command: string }>;
  findingCountsByRule: Array<{ rule: string; count: number }>;
}
