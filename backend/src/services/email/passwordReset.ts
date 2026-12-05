import type Database from 'better-sqlite3';
import { getDatabase } from '../../db/connection.js';
import { config } from '../../config.js';
import { findUserByEmail, findUserById, hashPassword, validatePassword } from '../auth/authService.js';
import { normalizeEmail } from './emailAddress.js';
import { createEmailToken, consumeEmailToken } from './tokenService.js';
import { createMailAdapter } from './adapters/factory.js';
import { renderResetPasswordTemplate } from './templates.js';
import {
  checkForgotPasswordIpLimit,
  recordForgotPasswordIp,
  checkMailAddressLimit,
  recordMailSentToAddress,
  checkResetPasswordIpLimit,
  recordResetPasswordIp
} from './mailRateLimiter.js';

export class PasswordResetError extends Error {
  constructor(
    message: string,
    public statusCode: number = 400,
    public code: string = 'VALIDATION_ERROR',
    public retryAfterSeconds?: number
  ) {
    super(message);
    this.name = 'PasswordResetError';
  }
}

export interface ForgotPasswordOptions {
  customDb?: Database.Database;
  ip?: string;
  nowMs?: number;
  minDurationMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
}

export interface ResetPasswordOptions {
  customDb?: Database.Database;
  ip?: string;
  nowMs?: number;
}

/**
 * Initiates self-service password reset:
 * - Always returns { status: "check_inbox" } with 200 status.
 * - If email syntax is invalid: throws EMAIL_INVALID (400).
 * - Rate limits: 5 requests/hr/IP, 3 mails/hr/address.
 *   Rate-limited requests also return 200 status: "check_inbox" without sending mail.
 * - Verified user: issues a 30-minute reset token, invalidates older unused reset tokens, sends reset mail.
 * - Unknown or unverified user: sends nothing, performs timing-equalization work.
 * - Observable timing equalized via injected minimum duration (default 300ms).
 */
export async function requestPasswordReset(
  rawEmail: unknown,
  options?: ForgotPasswordOptions
): Promise<{ status: 'check_inbox' }> {
  const startTime = Date.now();
  const minDurationMs = options?.minDurationMs ?? 300;
  const sleepFn = options?.sleepFn ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const nowMs = options?.nowMs ?? Date.now();
  const ip = options?.ip || '127.0.0.1';
  const db = options?.customDb || getDatabase();

  if (typeof rawEmail !== 'string' || !rawEmail.trim()) {
    throw new PasswordResetError('Please enter a valid email address [EMAIL_INVALID]', 400, 'EMAIL_INVALID');
  }

  const emailRes = normalizeEmail(rawEmail);
  if (!emailRes.valid || !emailRes.normalized) {
    throw new PasswordResetError('Please enter a valid email address [EMAIL_INVALID]', 400, 'EMAIL_INVALID');
  }

  const email = emailRes.normalized;

  // Rate limit checks
  const ipRate = checkForgotPasswordIpLimit(ip, nowMs);
  const addrRate = checkMailAddressLimit(email, nowMs);
  const isRateLimited = !ipRate.allowed || !addrRate.allowed;

  if (isRateLimited) {
    console.warn(`[PasswordReset] Forgot password request rate limited for IP/address.`);
  }

  // Lookup user
  const user = findUserByEmail(email, db);
  const isEligible = Boolean(user && user.email_verified_at && !isRateLimited);

  if (isEligible && user) {
    const nowIso = new Date(nowMs).toISOString();

    // Invalidate older unused reset tokens for this user
    db.prepare(`
      UPDATE email_tokens
      SET used_at = ?
      WHERE user_id = ? AND kind = 'reset' AND used_at IS NULL
    `).run(nowIso, user.id);

    // Issue new 30-minute reset token
    const tokenResult = createEmailToken({
      userId: user.id,
      kind: 'reset',
      emailAtIssue: email,
      requestedIp: ip,
      customDb: db,
      now: nowMs,
      publicBaseUrl: config.publicBaseUrl,
      nodeEnv: config.nodeEnv,
    });

    // Record rate limits
    recordForgotPasswordIp(ip, nowMs);
    recordMailSentToAddress(email, nowMs);

    // Dispatch email
    const rendered = renderResetPasswordTemplate({
      link: tokenResult.link
    });

    try {
      const adapter = createMailAdapter();
      await adapter.sendMail({
        to: email,
        subject: rendered.subject,
        text: rendered.text,
        html: rendered.html,
      });
    } catch (err: any) {
      console.error(`[Mail] Failed to send password reset email: ${err?.constructor?.name || 'Error'}`);
    }
  } else {
    // Unknown, unverified, or rate-limited branch: perform dummy hash work for timing parity
    await hashPassword('timing_parity_dummy_salt_hash_check_123');
  }

  // Minimum duration timing equalization
  const elapsed = Date.now() - startTime;
  if (elapsed < minDurationMs) {
    await sleepFn(minDurationMs - elapsed);
  }

  return { status: 'check_inbox' };
}

/**
 * Resets user password using a valid reset token:
 * - 1. Validates newPassword FIRST with signup rules (400 VALIDATION_ERROR, token untouched).
 * - 2. Consumes reset token (single use, expiry, kind=reset, email_at_issue equals user.email).
 *      All token failures return identical 400 EMAIL_TOKEN_INVALID.
 * - 3. In ONE transaction: sets new scrypt hash, updated_at, marks all unused reset tokens of user used,
 *      and deletes ALL sessions of that user.
 * - 4. Responds { reset: true } and does NOT log user in (no cookie).
 * - 5. Rate limit: 10/hour/IP => 429 EMAIL_RATE_LIMITED.
 */
export async function resetPasswordWithToken(
  rawToken: unknown,
  newPassword: unknown,
  options?: ResetPasswordOptions
): Promise<{ reset: true }> {
  const nowMs = options?.nowMs ?? Date.now();
  const ip = options?.ip || '127.0.0.1';
  const db = options?.customDb || getDatabase();

  // Rate limit check
  const ipRate = checkResetPasswordIpLimit(ip, nowMs);
  if (!ipRate.allowed) {
    throw new PasswordResetError(
      'Too many reset attempts, please try again later [EMAIL_RATE_LIMITED]',
      429,
      'EMAIL_RATE_LIMITED',
      ipRate.retryAfterSeconds
    );
  }

  if (typeof rawToken !== 'string' || !rawToken.trim()) {
    recordResetPasswordIp(ip, nowMs);
    throw new PasswordResetError('This link is invalid or has expired [EMAIL_TOKEN_INVALID]', 400, 'EMAIL_TOKEN_INVALID');
  }

  // 1. Validate newPassword FIRST with signup password rules (token untouched)
  const pVal = validatePassword(newPassword);
  if (!pVal.valid) {
    throw new PasswordResetError(
      `Validation error: ${pVal.error} [VALIDATION_ERROR]`,
      400,
      'VALIDATION_ERROR'
    );
  }

  recordResetPasswordIp(ip, nowMs);

  // 2. Consume reset token
  const consumeRes = consumeEmailToken({
    rawToken,
    expectedKind: 'reset',
    customDb: db,
    now: nowMs,
  });
  if (!consumeRes.valid || !consumeRes.tokenRecord) {
    throw new PasswordResetError('This link is invalid or has expired [EMAIL_TOKEN_INVALID]', 400, 'EMAIL_TOKEN_INVALID');
  }

  const { tokenRecord } = consumeRes;
  const user = findUserById(tokenRecord.user_id, db);
  if (!user || !user.email) {
    throw new PasswordResetError('This link is invalid or has expired [EMAIL_TOKEN_INVALID]', 400, 'EMAIL_TOKEN_INVALID');
  }

  // email_at_issue must equal user's current email
  if (
    !tokenRecord.email_at_issue ||
    user.email.toLowerCase() !== tokenRecord.email_at_issue.toLowerCase()
  ) {
    throw new PasswordResetError('This link is invalid or has expired [EMAIL_TOKEN_INVALID]', 400, 'EMAIL_TOKEN_INVALID');
  }

  // Check password not equal to username
  const passwordStr = newPassword as string;
  if (passwordStr.toLowerCase() === user.username.toLowerCase()) {
    throw new PasswordResetError('Validation error: password cannot be the same as username [VALIDATION_ERROR]', 400, 'VALIDATION_ERROR');
  }

  // 3. Hash password and execute single transaction
  const newHash = await hashPassword(passwordStr);
  const nowIso = new Date(nowMs).toISOString();

  const runTx = db.transaction(() => {
    // Set new password hash and updated_at
    db.prepare(`
      UPDATE users
      SET password_hash = ?, updated_at = ?
      WHERE id = ?
    `).run(newHash, nowIso, user.id);

    // Invalidate all other unused reset tokens for this user
    db.prepare(`
      UPDATE email_tokens
      SET used_at = ?
      WHERE user_id = ? AND kind = 'reset' AND used_at IS NULL
    `).run(nowIso, user.id);

    // Delete ALL sessions of this user
    db.prepare(`
      DELETE FROM sessions
      WHERE user_id = ?
    `).run(user.id);
  });

  runTx();

  return { reset: true };
}
