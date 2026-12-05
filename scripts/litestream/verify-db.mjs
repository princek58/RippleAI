import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

export function verifyDatabaseFile(dbPath) {
  if (!dbPath) {
    console.error('[verify-db] Fatal: No database path provided.');
    return { ok: false, error: 'NO_PATH' };
  }

  const resolved = path.resolve(dbPath);
  if (!fs.existsSync(resolved)) {
    console.log(`[verify-db] Database file does not exist at ${resolved}; skipping verification.`);
    return { ok: true, exists: false };
  }

  let db;
  try {
    db = new Database(resolved, { readonly: true, fileMustExist: true });

    // 1. PRAGMA integrity_check
    const integrityResult = db.pragma('integrity_check', { simple: true });
    if (integrityResult !== 'ok') {
      console.error(`[verify-db] Fatal: PRAGMA integrity_check failed: ${integrityResult}`);
      return { ok: false, error: `INTEGRITY_CHECK_FAILED: ${integrityResult}` };
    }

    // 2. Migrations tracking table verification
    const migrationsTable = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='_migrations'")
      .get();
    if (!migrationsTable) {
      console.error("[verify-db] Fatal: Required '_migrations' table does not exist in database.");
      return { ok: false, error: 'MIGRATIONS_TABLE_MISSING' };
    }

    // 3. Query projects and scans counts
    let projectsCount = 0;
    let scansCount = 0;
    try {
      const projRow = db.prepare('SELECT count(*) as count FROM projects').get();
      projectsCount = projRow ? projRow.count : 0;
    } catch {}

    try {
      const scanRow = db.prepare('SELECT count(*) as count FROM scans').get();
      scansCount = scanRow ? scanRow.count : 0;
    } catch {}

    console.log(`[verify-db] Database integrity check ok. Migrations verified. Projects: ${projectsCount}, Scans: ${scansCount}`);
    return {
      ok: true,
      exists: true,
      integrity: 'ok',
      projectsCount,
      scansCount
    };
  } catch (err) {
    console.error(`[verify-db] Fatal: Error while verifying database:`, err?.message);
    return { ok: false, error: err?.message || 'VERIFICATION_ERROR' };
  } finally {
    if (db && db.open) {
      try {
        db.close();
      } catch {}
    }
  }
}

// CLI entrypoint
const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve('scripts/litestream/verify-db.mjs');
if (isDirectRun || process.argv[1]?.endsWith('verify-db.mjs')) {
  const targetDb = process.argv[2] || process.env.DB_PATH;
  if (!targetDb) {
    console.error('[verify-db] Fatal: Missing DB_PATH argument or environment variable.');
    process.exit(1);
  }
  const result = verifyDatabaseFile(targetDb);
  if (!result.ok) {
    process.exit(1);
  }
  process.exit(0);
}

