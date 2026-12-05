import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import { getDatabase } from '../../db/connection.js';
import type { EmailTokenKind, EmailTokenRecord } from './types.js';

export const TOKEN_TTL_MS: Record<EmailTokenKind, number> = {
  verify: 24 * 60 * 60 * 1000, // 24 hours
  reset: 30 * 60 * 1000,        // 30 minutes
};

export interface CreateEmailTokenOptions {
  userId: string;
  kind: EmailTokenKind;
  requestedIp?: string | null;
  emailAtIssue?: string | null;
  customDb?: Database.Database;
  now?: number;
  randomBytesHex?: string;
  publicBaseUrl?: string;
  nodeEnv?: string;
}

export interface CreateEmailTokenResult {
  rawToken: string;
  tokenRecord: EmailTokenRecord;
  link: string;
}

export interface ConsumeEmailTokenOptions {
  rawToken: string;
  expectedKind: EmailTokenKind;
  currentEmail?: string | null;
  customDb?: Database.Database;
  now?: number;
}

export interface ConsumeEmailTokenResult {
  valid: boolean;
  error?: string;
  errorCode?: 'TOKEN_INVALID' | 'TOKEN_EXPIRED' | 'TOKEN_ALREADY_USED' | 'TOKEN_KIND_MISMATCH';
  tokenRecord?: EmailTokenRecord;
  userId?: string;
}

/**
 * Builds the external frontend verification or password reset link.
 * Built ONLY from PUBLIC_BASE_URL (never from request Host or X-Forwarded-Host).
 * Uses hash fragment (#token=<hex>) so the secret token never appears in server logs or Referer headers.
 */
export function buildTokenLink(
  kind: EmailTokenKind,
  rawToken: string,
  options?: { publicBaseUrl?: string; nodeEnv?: string }
): string {
  const env = options?.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  let baseUrl = (options?.publicBaseUrl ?? process.env.PUBLIC_BASE_URL ?? '').trim();

  if (!baseUrl) {
    if (env === 'production') {
      throw new Error('PUBLIC_BASE_URL environment variable is required in production');
    }
    baseUrl = 'http://localhost:3000';
  }

  // Remove trailing slashes
  baseUrl = baseUrl.replace(/\/+$/, '');

  const path = kind === 'verify' ? 'verify-email' : 'reset-password';
  return `${baseUrl}/${path}#token=${rawToken}`;
}

/**
 * Computes SHA-256 hash of the token.
 */
export function hashEmailToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

/**
 * Creates an email token:
 * 1. Generates 32 random bytes hex (64 chars) unless injected
 * 2. Computes SHA-256 hash (only hash is stored in DB)
 * 3. Invalidates older unused tokens of the same kind for this user
 * 4. Inserts new token record
 * 5. Builds link using PUBLIC_BASE_URL
 */
export function createEmailToken(options: CreateEmailTokenOptions): CreateEmailTokenResult {
  const db = options.customDb || getDatabase();
  const nowMs = options.now ?? Date.now();
  const createdAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + TOKEN_TTL_MS[options.kind]).toISOString();

  // Invalidate any older unused tokens of the same kind for this user
  db.prepare(`
    UPDATE email_tokens
    SET used_at = ?
    WHERE user_id = ? AND kind = ? AND used_at IS NULL
  `).run(createdAt, options.userId, options.kind);

  const rawToken = options.randomBytesHex || crypto.randomBytes(32).toString('hex');
  const tokenHash = hashEmailToken(rawToken);
  const tokenId = crypto.randomUUID();

  const ipTruncated = options.requestedIp ? options.requestedIp.slice(0, 45) : null;
  const emailAtIssue = options.emailAtIssue ? options.emailAtIssue.trim().toLowerCase() : null;

  db.prepare(`
    INSERT INTO email_tokens (id, user_id, kind, token_hash, created_at, expires_at, used_at, requested_ip, email_at_issue)
    VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)
  `).run(
    tokenId,
    options.userId,
    options.kind,
    tokenHash,
    createdAt,
    expiresAt,
    ipTruncated,
    emailAtIssue
  );

  const tokenRecord: EmailTokenRecord = {
    id: tokenId,
    user_id: options.userId,
    kind: options.kind,
    token_hash: tokenHash,
    created_at: createdAt,
    expires_at: expiresAt,
    used_at: null,
    requested_ip: ipTruncated,
    email_at_issue: emailAtIssue
  };

  const link = buildTokenLink(options.kind, rawToken, {
    publicBaseUrl: options.publicBaseUrl,
    nodeEnv: options.nodeEnv
  });

  return { rawToken, tokenRecord, link };
}

/**
 * Consumes an email token:
 * 1. Hashes incoming raw token
 * 2. Looks up record by hash
 * 3. Constant-time hash verification
 * 4. Verifies kind, expiration, and unused status
 * 5. Atomically sets used_at
 */
export function consumeEmailToken(options: ConsumeEmailTokenOptions): ConsumeEmailTokenResult {
  const db = options.customDb || getDatabase();
  const nowMs = options.now ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  if (!options.rawToken || typeof options.rawToken !== 'string') {
    return { valid: false, error: 'Invalid token', errorCode: 'TOKEN_INVALID' };
  }

  const computedHash = hashEmailToken(options.rawToken);
  const row = db.prepare('SELECT * FROM email_tokens WHERE token_hash = ?').get(computedHash) as EmailTokenRecord | undefined;

  if (!row) {
    return { valid: false, error: 'Token not found or invalid', errorCode: 'TOKEN_INVALID' };
  }

  // Constant-time comparison between computed hash and stored hash
  const hashBufA = Buffer.from(computedHash, 'hex');
  const hashBufB = Buffer.from(row.token_hash, 'hex');
  if (hashBufA.length !== hashBufB.length || !crypto.timingSafeEqual(hashBufA, hashBufB)) {
    return { valid: false, error: 'Token verification failed', errorCode: 'TOKEN_INVALID' };
  }

  // Verify kind matches expected
  if (row.kind !== options.expectedKind) {
    return { valid: false, error: 'Token kind mismatch', errorCode: 'TOKEN_KIND_MISMATCH' };
  }

  // Verify email has not changed since issue (if current email provided and issue email recorded)
  if (row.email_at_issue && options.currentEmail !== undefined && options.currentEmail !== null) {
    const normalizedCurrent = options.currentEmail.trim().toLowerCase();
    if (normalizedCurrent !== row.email_at_issue.toLowerCase()) {
      return { valid: false, error: 'Email address has changed since token was issued', errorCode: 'TOKEN_INVALID' };
    }
  }

  // Verify token has not already been used
  if (row.used_at !== null) {
    return { valid: false, error: 'Token has already been used', errorCode: 'TOKEN_ALREADY_USED' };
  }

  // Verify token is not expired
  const expiresAtMs = new Date(row.expires_at).getTime();
  if (expiresAtMs <= nowMs) {
    return { valid: false, error: 'Token has expired', errorCode: 'TOKEN_EXPIRED' };
  }

  // Atomically mark token as used
  const updateRes = db.prepare(`
    UPDATE email_tokens
    SET used_at = ?
    WHERE id = ? AND used_at IS NULL
  `).run(nowIso, row.id);

  if (updateRes.changes === 0) {
    return { valid: false, error: 'Token has already been used', errorCode: 'TOKEN_ALREADY_USED' };
  }

  return {
    valid: true,
    tokenRecord: { ...row, used_at: nowIso },
    userId: row.user_id
  };
}

/**
 * Invalidates older unused tokens of a given kind for a specific user.
 */
export function invalidateOlderTokens(
  userId: string,
  kind: EmailTokenKind,
  customDb?: Database.Database,
  nowIso?: string
): number {
  const db = customDb || getDatabase();
  const timestamp = nowIso || new Date().toISOString();
  const res = db.prepare(`
    UPDATE email_tokens
    SET used_at = ?
    WHERE user_id = ? AND kind = ? AND used_at IS NULL
  `).run(timestamp, userId, kind);
  return res.changes;
}

/**
 * Helper to purge expired tokens from the database.
 * NOTE: As per specifications, this is NOT called automatically.
 */
export function purgeExpiredTokens(
  customDb?: Database.Database,
  nowIso?: string
): number {
  const db = customDb || getDatabase();
  const cutoff = nowIso || new Date().toISOString();
  const res = db.prepare(`
    DELETE FROM email_tokens
    WHERE expires_at < ?
  `).run(cutoff);
  return res.changes;
}
