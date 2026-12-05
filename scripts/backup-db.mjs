import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import Database from 'better-sqlite3';

export async function backupDatabase(options = {}) {
  const sourceDbPath = path.resolve(options.db || process.env.DB_PATH || 'backend/data/ripple.db');
  
  if (!fs.existsSync(sourceDbPath)) {
    throw new Error(`Source database does not exist at ${sourceDbPath}`);
  }

  let outPath = options.out;
  if (!outPath) {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupDir = path.resolve('backend/data/backups');
    fs.mkdirSync(backupDir, { recursive: true });
    outPath = path.join(backupDir, `ripple-${timestamp}.db`);
  } else {
    outPath = path.resolve(outPath);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
  }

  if (fs.existsSync(outPath)) {
    throw new Error(`Fatal: Output file already exists at ${outPath}. Refusing to overwrite.`);
  }

  const sourceDb = new Database(sourceDbPath, { readonly: true });
  try {
    // Perform consistent online backup
    await sourceDb.backup(outPath);
  } finally {
    sourceDb.close();
  }

  // Verify backup integrity
  const backupDb = new Database(outPath, { readonly: true });
  let integrityOk = false;
  let tables = [];
  const tableCounts = {};

  try {
    const check = backupDb.prepare('PRAGMA integrity_check').all();
    integrityOk = check.length === 1 && (check[0].integrity_check === 'ok' || Object.values(check[0])[0] === 'ok');
    if (!integrityOk) {
      throw new Error(`Backup failed integrity check: ${JSON.stringify(check)}`);
    }

    const rows = backupDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
    tables = rows.map(r => r.name);

    for (const t of tables) {
      const countRow = backupDb.prepare(`SELECT COUNT(*) AS count FROM "${t}"`).get();
      tableCounts[t] = countRow.count;
    }
  } finally {
    backupDb.close();
  }

  const outStat = fs.statSync(outPath);
  const srcStat = fs.statSync(sourceDbPath);
  const backupSha256 = crypto.createHash('sha256').update(fs.readFileSync(outPath)).digest('hex');

  return {
    sourceDbPath,
    sourceSizeBytes: srcStat.size,
    backupPath: outPath,
    backupSizeBytes: outStat.size,
    backupSha256,
    integrityCheck: integrityOk ? 'ok' : 'failed',
    tableCounts
  };
}

// CLI execution
if (process.argv[1] && (process.argv[1].endsWith('backup-db.mjs') || process.argv[1].endsWith('backup-db.js'))) {
  const args = process.argv.slice(2);
  let outArg = null;
  let dbArg = null;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out' && args[i + 1]) {
      outArg = args[i + 1];
      i++;
    } else if (args[i] === '--db' && args[i + 1]) {
      dbArg = args[i + 1];
      i++;
    }
  }

  backupDatabase({ out: outArg, db: dbArg })
    .then((result) => {
      console.log('--- Database Backup Complete ---');
      console.log(`Source: ${result.sourceDbPath} (${(result.sourceSizeBytes / 1024).toFixed(1)} KB)`);
      console.log(`Backup: ${result.backupPath} (${(result.backupSizeBytes / 1024).toFixed(1)} KB)`);
      console.log(`SHA-256: ${result.backupSha256}`);
      console.log(`Integrity Check: ${result.integrityCheck}`);
      console.log('Table Row Counts:');
      for (const [t, count] of Object.entries(result.tableCounts)) {
        console.log(`  - ${t}: ${count}`);
      }
      console.log('RESULT: integrity ok');
    })
    .catch((err) => {
      console.error(err.message);
      console.error(`RESULT: FAILED - ${err.message}`);
      process.exit(1);
    });
}
