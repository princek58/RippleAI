import type Database from 'better-sqlite3';
import config from '../../config.js';
import type { AuthUser } from '../../types.js';

export interface QuotaCheckResult {
  allowed: boolean;
  retryAfterSeconds: number;
  error?: string;
}

const ONE_HOUR_MS = 60 * 60 * 1000;
const aiHourlyUsage = new Map<string, number[]>();

/**
 * Checks per-user active project limit (default 5) when QUOTAS_ENABLED=true.
 * Admins and public sample projects (is_public = 1) are excluded/exempt.
 */
export function checkUserProjectQuota(
  db: Database.Database,
  user: AuthUser | null | undefined,
  maxProjects = config.maxProjectsPerUser
): QuotaCheckResult {
  if (!config.quotasEnabled) {
    return { allowed: true, retryAfterSeconds: 0 };
  }
  if (!user || user.role === 'admin') {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const row = db
    .prepare('SELECT COUNT(*) as c FROM projects WHERE owner_id = ? AND is_public = 0')
    .get(user.id) as { c: number } | undefined;
  const count = row?.c ?? 0;

  if (count >= maxProjects) {
    return {
      allowed: false,
      retryAfterSeconds: 3600,
      error: `Project quota exceeded (maximum ${maxProjects} projects per user) [QUOTA_EXCEEDED]`,
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Sliding 1-hour AI question quota per user (default 20/hr) when QUOTAS_ENABLED=true.
 * Admin users and public sample projects are exempt.
 */
export function checkAndConsumeAiUserQuota(
  user: AuthUser | null | undefined,
  isPublicProject: boolean,
  maxPerHour = config.aiQuestionsPerHourPerUser,
  nowMs = Date.now(),
  fallbackKey = 'anonymous'
): QuotaCheckResult {
  if (!config.quotasEnabled) {
    return { allowed: true, retryAfterSeconds: 0 };
  }
  if (user?.role === 'admin' || isPublicProject) {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const key = user?.id || fallbackKey;
  const cutoff = nowMs - ONE_HOUR_MS;
  const timestamps = (aiHourlyUsage.get(key) || []).filter((ts) => ts > cutoff);

  if (timestamps.length >= maxPerHour) {
    aiHourlyUsage.set(key, timestamps);
    const oldest = timestamps[0];
    const retryAfter = Math.max(1, Math.ceil((oldest + ONE_HOUR_MS - nowMs) / 1000));
    return {
      allowed: false,
      retryAfterSeconds: retryAfter,
      error: `Hourly AI question quota exceeded (maximum ${maxPerHour} per hour) [QUOTA_EXCEEDED]`,
    };
  }

  timestamps.push(nowMs);
  aiHourlyUsage.set(key, timestamps);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function resetQuotasForTest(): void {
  aiHourlyUsage.clear();
}
