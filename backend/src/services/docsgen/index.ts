/**
 * backend/src/services/docsgen/index.ts
 *
 * Entry point for Documentation Generation service.
 */

import type Database from 'better-sqlite3';
import type { DocKind, DocLang, GeneratedDocResult } from './types.js';
import { collectProjectDocsData } from './collector.js';
import { generateDocMarkdown } from './generator.js';

export * from './types.js';
export * from './templates.js';
export * from './collector.js';
export * from './generator.js';

export class DocsGenService {
  constructor(private db: Database.Database) {}

  public getProjectDocs(projectId: string, kind: DocKind = 'readme', lang: DocLang = 'en'): GeneratedDocResult {
    // Check if feature flag disables doc generation
    if (process.env.DOCS_GEN === 'false') {
      const err = new Error('Documentation generation is disabled via DOCS_GEN configuration.');
      (err as any).status = 404;
      (err as any).code = 'DOCS_GEN_DISABLED';
      throw err;
    }

    const data = collectProjectDocsData(this.db, projectId);
    return generateDocMarkdown(data, kind, lang);
  }
}
