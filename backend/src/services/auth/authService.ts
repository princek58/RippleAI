import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import { getDatabase } from '../../db/connection.js';
import type { AuthUser, SessionRecord, UserRecord } from '../../types.js';

export const SCRYPT_N = 16384;
export const SCRYPT_R = 8;
export const SCRYPT_P = 1;
export const SCRYPT_KEYLEN = 64;
export const SCRYPT_SALT_BYTES = 16;

/**
 * Precomputed valid dummy hash with N=16384, r=8, p=1.
 * Used for constant-time dummy verification when a username is not found,
 * preventing username enumeration timing attacks.
 */
export const DUMMY_HASH =
  'scrypt$16384$8$1$Y2hhbmdlbWVzYWx0MTIzNA==$8X5D9X8H+vR1GzM6hA7B7s4f2lO4s8P1q2R3t4U5v6w7x8y9z0A1B2C3D4E5F6G7H8I9J0K1L2M3N4O5P6Q==';

export const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password123', '1234567890', '123456789', '12345678',
  'qwertyuiop', 'admin12345', 'administrator', 'welcome123', 'welcome1234',
  'iloveyou123', 'sunshine123', 'princess123', 'football123', 'monkey1234',
  'dragon1234', 'master1234', 'michael123', 'shadow1234', 'superman12',
  'charlie123', 'trustno123', 'jordan1234', 'harley1234', 'system1234',
  'testing123', 'passcode12', 'secret1234', 'default123', 'changeme12',
  'letmein123', 'killer1234', 'soccer1234', 'computer12', 'batman1234',
  'orange1234', 'hunter1234', 'cookie1234', 'chelsea123', 'freedom123',
  'starwars12', 'whatever12', 'mustang123', 'jennifer12', 'summer1234',
  'bailey1234', 'silver1234', 'liverpool1', 'arsenal123', 'thunder123'
]);

export function validateUsername(username: unknown): { valid: boolean; error?: string; normalized?: string } {
  if (typeof username !== 'string') {
    return { valid: false, error: 'username must be a string' };
  }
  const trimmed = username.trim().toLowerCase();
  if (trimmed.length < 3 || trimmed.length > 32) {
    return { valid: false, error: 'username must be between 3 and 32 characters' };
  }
  if (!/^[a-z0-9_.-]+$/.test(trimmed)) {
    return { valid: false, error: 'username may only contain lowercase letters, digits, underscores, dots, or hyphens' };
  }
  return { valid: true, normalized: trimmed };
}

export function validatePassword(password: unknown, username?: string): { valid: boolean; error?: string } {
  if (typeof password !== 'string') {
    return { valid: false, error: 'password must be a string' };
  }
  if (password.length < 10) {
    return { valid: false, error: 'password must be at least 10 characters' };
  }
  if (password.length > 128) {
    return { valid: false, error: 'password must be at most 128 characters' };
  }
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    return { valid: false, error: 'password must contain at least one letter and one digit' };
  }
  if (username && password.toLowerCase() === username.toLowerCase()) {
    return { valid: false, error: 'password must not equal username' };
  }
  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    return { valid: false, error: 'password is too common' };
  }
  return { valid: true };
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(SCRYPT_SALT_BYTES);
  const derivedKey = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      SCRYPT_KEYLEN,
      { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 64 * 1024 * 1024 },
      (err, key) => {
        if (err) return reject(err);
        resolve(key);
      }
    );
  });

  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64')}$${derivedKey.toString('base64')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  try {
    if (!storedHash || typeof storedHash !== 'string') {
      return false;
    }
    const parts = storedHash.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') {
      return false;
    }

    const N = parseInt(parts[1], 10);
    const r = parseInt(parts[2], 10);
    const p = parseInt(parts[3], 10);

    if (isNaN(N) || isNaN(r) || isNaN(p) || N <= 1 || r < 1 || p < 1) {
      return false;
    }

    const salt = Buffer.from(parts[4], 'base64');
    const expectedHash = Buffer.from(parts[5], 'base64');

    if (salt.length === 0 || expectedHash.length === 0) {
      return false;
    }

    const derivedKey = await new Promise<Buffer>((resolve, reject) => {
      crypto.scrypt(
        password,
        salt,
        expectedHash.length,
        { N, r, p, maxmem: 64 * 1024 * 1024 },
        (err, key) => {
          if (err) return reject(err);
          resolve(key);
        }
      );
    });

    if (derivedKey.length !== expectedHash.length) {
      return false;
    }

    return crypto.timingSafeEqual(derivedKey, expectedHash);
  } catch {
    return false;
  }
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function findUserByUsername(username: string, customDb?: Database.Database): UserRecord | null {
  const db = customDb || getDatabase();
  const normalized = username.trim().toLowerCase();
  const row = db
    .prepare('SELECT id, username, password_hash, role, created_at, updated_at, last_login_at, email, email_verified_at FROM users WHERE username = ?')
    .get(normalized) as UserRecord | undefined;
  return row || null;
}

export function findUserById(id: string, customDb?: Database.Database): UserRecord | null {
  const db = customDb || getDatabase();
  const row = db
    .prepare('SELECT id, username, password_hash, role, created_at, updated_at, last_login_at, email, email_verified_at FROM users WHERE id = ?')
    .get(id) as UserRecord | undefined;
  return row || null;
}

export function findUserByEmail(email: string, customDb?: Database.Database): UserRecord | null {
  const db = customDb || getDatabase();
  const normalized = email.trim().toLowerCase();
  const row = db
    .prepare('SELECT id, username, password_hash, role, created_at, updated_at, last_login_at, email, email_verified_at FROM users WHERE LOWER(email) = ?')
    .get(normalized) as UserRecord | undefined;
  return row || null;
}

export function createUser(
  username: string,
  passwordHash: string,
  emailOrCustomDb?: string | null | Database.Database,
  customDb?: Database.Database
): UserRecord {
  let email: string | null = null;
  let db: Database.Database;

  if (typeof emailOrCustomDb === 'string') {
    email = emailOrCustomDb;
    db = customDb || getDatabase();
  } else if (emailOrCustomDb && typeof emailOrCustomDb === 'object' && 'prepare' in emailOrCustomDb) {
    db = emailOrCustomDb as Database.Database;
  } else {
    email = null;
    db = customDb || getDatabase();
  }

  const normalized = username.trim().toLowerCase();
  const normalizedEmail = email ? email.trim().toLowerCase() : null;
  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  db.prepare(`
    INSERT INTO users (id, username, password_hash, role, created_at, updated_at, last_login_at, email, email_verified_at)
    VALUES (?, ?, ?, 'user', ?, ?, ?, ?, NULL)
  `).run(id, normalized, passwordHash, now, now, now, normalizedEmail);

  return {
    id,
    username: normalized,
    password_hash: passwordHash,
    role: 'user',
    created_at: now,
    updated_at: now,
    last_login_at: now,
    email: normalizedEmail,
    email_verified_at: null
  };
}

export function updateUserLastLogin(userId: string, customDb?: Database.Database): void {
  const db = customDb || getDatabase();
  const now = new Date().toISOString();
  db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now, userId);
}

export function verifyUserEmail(userId: string, customDb?: Database.Database): boolean {
  const db = customDb || getDatabase();
  const now = new Date().toISOString();
  const res = db.prepare('UPDATE users SET email_verified_at = ?, updated_at = ? WHERE id = ?').run(now, now, userId);
  return res.changes > 0;
}

export async function createSession(
  userId: string,
  userAgent?: string,
  customDb?: Database.Database
): Promise<{ rawToken: string; session: SessionRecord }> {
  const db = customDb || getDatabase();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);

  const sessionId = crypto.randomUUID();
  const now = Date.now();
  const createdAt = new Date(now).toISOString();
  const expiresAt = new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString();
  const lastSeenAt = createdAt;
  const ua = userAgent ? userAgent.slice(0, 200) : null;

  db.prepare(`
    INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at, last_seen_at, user_agent)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(sessionId, userId, tokenHash, createdAt, expiresAt, lastSeenAt, ua);

  const session: SessionRecord = {
    id: sessionId,
    user_id: userId,
    token_hash: tokenHash,
    created_at: createdAt,
    expires_at: expiresAt,
    last_seen_at: lastSeenAt,
    user_agent: ua
  };

  return { rawToken, session };
}

export async function validateSession(
  rawToken: string,
  customDb?: Database.Database
): Promise<{ user: AuthUser; session: SessionRecord } | null> {
  if (!rawToken || typeof rawToken !== 'string') {
    return null;
  }

  const db = customDb || getDatabase();
  const tokenHash = hashToken(rawToken);

  const row = db
    .prepare(`
      SELECT 
        s.id AS session_id,
        s.user_id,
        s.token_hash,
        s.created_at AS session_created_at,
        s.expires_at,
        s.last_seen_at,
        s.user_agent,
        u.id AS user_id,
        u.username,
        u.role,
        u.email,
        u.email_verified_at
      FROM sessions s
      JOIN users u ON s.user_id = u.id
      WHERE s.token_hash = ?
    `)
    .get(tokenHash) as any;

  if (!row) {
    return null;
  }

  const now = Date.now();
  const expiresAtMs = new Date(row.expires_at).getTime();
  if (isNaN(expiresAtMs) || now > expiresAtMs) {
    // Session expired; delete it
    try {
      db.prepare('DELETE FROM sessions WHERE id = ?').run(row.session_id);
    } catch {}
    return null;
  }

  // Update last_seen_at if more than 10 minutes (600,000 ms) have passed
  const lastSeenMs = new Date(row.last_seen_at).getTime();
  if (isNaN(lastSeenMs) || now - lastSeenMs > 10 * 60 * 1000) {
    try {
      db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(
        new Date(now).toISOString(),
        row.session_id
      );
    } catch {}
  }

  return {
    user: {
      id: row.user_id,
      username: row.username,
      role: row.role as 'user' | 'admin',
      email: row.email ?? null,
      email_verified_at: row.email_verified_at ?? null,
    },
    session: {
      id: row.session_id,
      user_id: row.user_id,
      token_hash: row.token_hash,
      created_at: row.session_created_at,
      expires_at: row.expires_at,
      last_seen_at: row.last_seen_at,
      user_agent: row.user_agent
    }
  };
}

export function revokeSession(rawToken: string, customDb?: Database.Database): void {
  if (!rawToken || typeof rawToken !== 'string') return;
  const db = customDb || getDatabase();
  const tokenHash = hashToken(rawToken);
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function revokeAllUserSessions(userId: string, customDb?: Database.Database): void {
  if (!userId) return;
  const db = customDb || getDatabase();
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

let lastCleanupTimestamp = 0;

export function cleanupExpiredSessions(customDb?: Database.Database): number {
  const db = customDb || getDatabase();
  const now = new Date().toISOString();
  const result = db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
  lastCleanupTimestamp = Date.now();
  return result.changes;
}

export function opportunisticCleanupExpiredSessions(customDb?: Database.Database): void {
  const now = Date.now();
  // Clean up at most once per hour (3,600,000 ms)
  if (now - lastCleanupTimestamp > 3600 * 1000) {
    try {
      cleanupExpiredSessions(customDb);
    } catch {}
  }
}

export class PasswordChangeError extends Error {
  constructor(
    message: string,
    public statusCode = 400,
    public code = 'VALIDATION_ERROR'
  ) {
    super(message);
    this.name = 'PasswordChangeError';
  }
}

/**
 * Changes a user's password atomically in a single SQL transaction:
 * - Verifies current password (timing-safe via scrypt)
 * - Validates new password rules (cannot equal current, 10-128 chars, letter+digit, etc.)
 * - Updates users.password_hash and users.updated_at
 * - Deletes ALL OTHER sessions of that user while keeping currentSessionTokenHash
 */
export async function changePassword(
  userId: string,
  currentSessionTokenHash: string | null | undefined,
  currentPassword: string,
  newPassword: string,
  customDb?: Database.Database,
  _injectTxFailure = false
): Promise<{ changed: boolean }> {
  const db = customDb || getDatabase();
  const user = findUserById(userId, db);
  if (!user) {
    await verifyPassword(currentPassword, DUMMY_HASH);
    throw new PasswordChangeError(
      'Current password is incorrect [AUTH_INVALID_CREDENTIALS]',
      401,
      'AUTH_INVALID_CREDENTIALS'
    );
  }

  const isMatch = await verifyPassword(currentPassword, user.password_hash);
  if (!isMatch) {
    throw new PasswordChangeError(
      'Current password is incorrect [AUTH_INVALID_CREDENTIALS]',
      401,
      'AUTH_INVALID_CREDENTIALS'
    );
  }

  if (newPassword === currentPassword) {
    throw new PasswordChangeError(
      'New password must be different from current password [VALIDATION_ERROR]',
      400,
      'VALIDATION_ERROR'
    );
  }

  const pVal = validatePassword(newPassword, user.username);
  if (!pVal.valid) {
    throw new PasswordChangeError(
      `Validation error: ${pVal.error} [VALIDATION_ERROR]`,
      400,
      'VALIDATION_ERROR'
    );
  }

  const newHash = await hashPassword(newPassword);
  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      newHash,
      now,
      userId
    );

    if (_injectTxFailure) {
      throw new Error('Simulated transaction failure after hash update');
    }

    if (currentSessionTokenHash) {
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(
        userId,
        currentSessionTokenHash
      );
    } else {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    }
  });

  tx();

  return { changed: true };
}
