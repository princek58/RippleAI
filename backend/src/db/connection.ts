import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import config from '../config.js';
import { runMigrations } from './migrate.js';

let dbInstance: Database.Database | null = null;
let customDbPath: string | null = null;

export function isTestEnvironment(): boolean {
  return Boolean(process.env.VITEST || process.env.NODE_ENV === 'test');
}

export function assertNotRealDbUnderTesting(targetPath: string): void {
  if (isTestEnvironment() && targetPath !== ':memory:') {
    const resolvedTarget = path.resolve(targetPath);
    const defaultPath = path.resolve(config.defaultDbPath);
    const isMatch = process.platform === 'win32'
      ? resolvedTarget.toLowerCase() === defaultPath.toLowerCase()
      : resolvedTarget === defaultPath;

    if (isMatch) {
      throw new Error(
        `[REAL-DB-GUARD] Refusing to open real production database at "${targetPath}" under test environment (VITEST/NODE_ENV=test). Tests must configure a hermetic temp DB via setCustomDbPath() or DB_PATH.`
      );
    }
  }
}

export function setCustomDbPath(path: string | null): void {
  customDbPath = path;
}

export function getCustomDbPath(): string | null {
  return customDbPath;
}

export function createDatabase(dbPath?: string): Database.Database {
  const targetPath = dbPath || customDbPath || config.dbPath;

  assertNotRealDbUnderTesting(targetPath);

  if (targetPath !== ':memory:') {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new Database(targetPath);

  // Enable foreign keys
  db.pragma('foreign_keys = ON');

  // Enable WAL mode and Litestream replication settings for persistent files
  if (targetPath !== ':memory:') {
    db.pragma('journal_mode = WAL');
    db.pragma('busy_timeout = 5000');
    db.pragma('synchronous = NORMAL');
  }

  // Automatically apply migrations
  runMigrations(db);

  return db;
}

export function getDatabase(dbPath?: string): Database.Database {
  if (!dbInstance) {
    dbInstance = createDatabase(dbPath);
  }
  return dbInstance;
}

export function setDatabase(db: Database.Database): void {
  if (dbInstance && dbInstance.open && dbInstance !== db) {
    dbInstance.close();
  }
  dbInstance = db;
}

export function closeDatabase(): void {
  if (dbInstance && dbInstance.open) {
    dbInstance.close();
    dbInstance = null;
  }
}
