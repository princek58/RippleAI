import type Database from 'better-sqlite3';
import { getDatabase } from '../../db/connection.js';

let lastPurgeTimestamp = 0;
const ONE_HOUR_MS = 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export interface PurgeOptions {
  customDb?: Database.Database;
  force?: boolean;
  nowMs?: number;
}

/**
 * Opportunistically purges unverified user accounts:
 * - Runs at most once per hour per process (unless forced in tests).
 * - Target accounts:
 *   - email IS NOT NULL
 *   - email_verified_at IS NULL
 *   - role = 'user'
 *   - created_at < now - 7 days
 *   - Owns ZERO projects (projects.owner_id has no cascade; never deletes project owners).
 * - SQLite foreign keys cascade and delete sessions and email_tokens automatically.
 * - Logs only the numeric count of purged users (never emails, usernames, or IDs).
 */
export function opportunisticPurgeUnverifiedUsers(options?: PurgeOptions): number {
  const nowMs = options?.nowMs ?? Date.now();

  if (!options?.force && nowMs - lastPurgeTimestamp < ONE_HOUR_MS) {
    return 0;
  }

  lastPurgeTimestamp = nowMs;

  const db = options?.customDb || getDatabase();
  const cutoffIso = new Date(nowMs - SEVEN_DAYS_MS).toISOString();

  try {
    const res = db.prepare(`
      DELETE FROM users
      WHERE email IS NOT NULL
        AND email_verified_at IS NULL
        AND role = 'user'
        AND created_at < ?
        AND NOT EXISTS (
          SELECT 1 FROM projects WHERE projects.owner_id = users.id
        )
    `).run(cutoffIso);

    const count = res.changes;
    if (count > 0) {
      console.log(`[EmailPurge] Purged ${count} unverified users older than 7 days.`);
    }
    return count;
  } catch (err: any) {
    console.error(`[EmailPurge] Failed to run opportunistic purge: ${err?.constructor?.name || 'Error'}`);
    return 0;
  }
}

export const purgeUnverifiedUsers = (options?: PurgeOptions) =>
  opportunisticPurgeUnverifiedUsers({ ...options, force: true });

export function resetPurgeTimerForTest(): void {
  lastPurgeTimestamp = 0;
}
