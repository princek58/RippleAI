import type Database from 'better-sqlite3';
import { getDatabase } from '../../db/connection.js';
import { config } from '../../config.js';
import {
  findUserById,
  findUserByEmail,
  verifyPassword,
  DUMMY_HASH
} from '../auth/authService.js';
import {
  checkLoginUserLimit,
  recordLoginFailure,
  resetLoginUserFailures
} from '../auth/rateLimiter.js';
import { normalizeEmail } from './emailAddress.js';
import { createEmailToken } from './tokenService.js';
import { createMailAdapter } from './adapters/factory.js';
import {
  renderVerifyEmailTemplate,
  renderEmailChangedTemplate,
  renderAccountAlreadyExistsTemplate
} from './templates.js';
import {
  checkEmailChangeUserLimit,
  recordEmailChangeUser,
  checkAlreadyExistsMailLimit,
  recordAlreadyExistsMail,
  checkEmailChangedNoticeLimit,
  recordEmailChangedNotice
} from './mailRateLimiter.js';

export class EmailChangeError extends Error {
  constructor(
    message: string,
    public statusCode: number = 400,
    public code: string = 'VALIDATION_ERROR',
    public retryAfterSeconds?: number
  ) {
    super(message);
    this.name = 'EmailChangeError';
  }
}

export interface ChangeEmailOptions {
  customDb?: Database.Database;
  nowMs?: number;
}

export type ChangeEmailResult =
  | { status: 'no_change' }
  | { status: 'check_inbox' };

/**
 * Changes user email:
 * - Requires authenticated user.
 * - Verifies current password using dummy-scrypt & per-user limiter (401 AUTH_INVALID_CREDENTIALS).
 * - Normalizes, validates, and disposable-checks newEmail (400 EMAIL_INVALID).
 * - If newEmail equals current email => returns { status: 'no_change' }.
 * - If newEmail is registered to another user => returns { status: 'check_inbox' } with NO change,
 *   sending "account already exists" email to that address (max 1/hr).
 * - Otherwise in ONE SQL transaction:
 *   - Updates users.email to new normalized address, sets email_verified_at = NULL, updated_at = now.
 *   - Marks all unused verify AND reset tokens of the user as used.
 *   - Issues fresh verification token for new address and sends verification email.
 *   - If old email was verified, sends "email changed" notice to the OLD address (max 1/hr).
 * - User rate limit: max 5 email changes per hour.
 * - Returns { status: 'check_inbox' }.
 */
export async function changeUserEmail(
  userId: string,
  currentPassword: unknown,
  rawNewEmail: unknown,
  options?: ChangeEmailOptions
): Promise<ChangeEmailResult> {
  const nowMs = options?.nowMs ?? Date.now();
  const db = options?.customDb || getDatabase();

  const user = findUserById(userId, db);
  if (!user) {
    await verifyPassword(typeof currentPassword === 'string' ? currentPassword : '', DUMMY_HASH);
    throw new EmailChangeError('Login required [AUTH_REQUIRED]', 401, 'AUTH_REQUIRED');
  }

  // 1. Password input format check
  if (typeof currentPassword !== 'string' || !currentPassword) {
    throw new EmailChangeError('Current password is required [VALIDATION_ERROR]', 400, 'VALIDATION_ERROR');
  }

  // 2. Check per-user failure rate limit (5 failures per 15 minutes)
  const userRate = checkLoginUserLimit(user.username);
  if (!userRate.allowed) {
    throw new EmailChangeError(
      'Too many attempts [AUTH_RATE_LIMITED]',
      429,
      'AUTH_RATE_LIMITED',
      userRate.retryAfterSeconds
    );
  }

  // 3. Verify current password
  const isPasswordCorrect = await verifyPassword(currentPassword, user.password_hash);
  if (!isPasswordCorrect) {
    recordLoginFailure(user.username);
    throw new EmailChangeError('Current password is incorrect [AUTH_INVALID_CREDENTIALS]', 401, 'AUTH_INVALID_CREDENTIALS');
  }

  resetLoginUserFailures(user.username);

  // 4. Validate new email
  if (typeof rawNewEmail !== 'string' || !rawNewEmail.trim()) {
    throw new EmailChangeError('Please enter a valid email address [EMAIL_INVALID]', 400, 'EMAIL_INVALID');
  }

  const emailRes = normalizeEmail(rawNewEmail);
  if (!emailRes.valid || !emailRes.normalized) {
    throw new EmailChangeError('Please enter a valid email address [EMAIL_INVALID]', 400, 'EMAIL_INVALID');
  }

  const newEmail = emailRes.normalized;
  const currentEmail = user.email ? user.email.toLowerCase() : null;

  // 5. If new email equals current email => no_change
  if (currentEmail && newEmail === currentEmail) {
    return { status: 'no_change' };
  }

  // 6. Check per-user email change rate limit (5 changes per hour)
  const changeLimit = checkEmailChangeUserLimit(user.id, nowMs);
  if (!changeLimit.allowed) {
    throw new EmailChangeError(
      'Too many email changes, please try again later [EMAIL_RATE_LIMITED]',
      429,
      'EMAIL_RATE_LIMITED',
      changeLimit.retryAfterSeconds
    );
  }

  // 7. Check if newEmail is owned by ANOTHER user
  const existingUser = findUserByEmail(newEmail, db);
  if (existingUser && existingUser.id !== user.id) {
    // Parity branch: respond 200 { data: { status: "check_inbox" } }, change nothing, send account-exists mail (max 1/hr)
    const existsLimit = checkAlreadyExistsMailLimit(newEmail, nowMs);
    if (existsLimit.allowed) {
      recordAlreadyExistsMail(newEmail, nowMs);
      const rendered = renderAccountAlreadyExistsTemplate();
      try {
        const adapter = createMailAdapter();
        await adapter.sendMail({
          to: newEmail,
          subject: rendered.subject,
          text: rendered.text,
          html: rendered.html,
        });
      } catch (err: any) {
        console.error(`[Mail] Failed to send account exists email: ${err?.constructor?.name || 'Error'}`);
      }
    }
    return { status: 'check_inbox' };
  }

  // 8. New unique email branch: execute in ONE transaction
  const oldEmail = user.email;
  const oldWasVerified = Boolean(user.email && user.email_verified_at);
  const nowIso = new Date(nowMs).toISOString();

  let tokenResult: ReturnType<typeof createEmailToken>;

  const runTx = db.transaction(() => {
    // Update user record: new email, email_verified_at = NULL, updated_at = now
    db.prepare(`
      UPDATE users
      SET email = ?, email_verified_at = NULL, updated_at = ?
      WHERE id = ?
    `).run(newEmail, nowIso, user.id);

    // Invalidate all unused verify AND reset tokens for this user
    db.prepare(`
      UPDATE email_tokens
      SET used_at = ?
      WHERE user_id = ? AND used_at IS NULL
    `).run(nowIso, user.id);

    // Issue verify token for the new address (24 hours = 86400 seconds)
    tokenResult = createEmailToken({
      userId: user.id,
      kind: 'verify',
      emailAtIssue: newEmail,
      customDb: db,
      now: nowMs,
      publicBaseUrl: config.publicBaseUrl,
      nodeEnv: config.nodeEnv,
    });
  });

  runTx();

  // Record rate limit for email change
  recordEmailChangeUser(user.id, nowMs);

  // Send verification email to NEW address
  const verifyRendered = renderVerifyEmailTemplate({
    link: tokenResult!.link
  });

  try {
    const adapter = createMailAdapter();
    await adapter.sendMail({
      to: newEmail,
      subject: verifyRendered.subject,
      text: verifyRendered.text,
      html: verifyRendered.html,
    });
  } catch (err: any) {
    console.error(`[Mail] Failed to send email change verification: ${err?.constructor?.name || 'Error'}`);
  }

  // If OLD email was verified, send "email changed" notice to OLD address
  if (oldWasVerified && oldEmail) {
    const oldNoticeLimit = checkEmailChangedNoticeLimit(oldEmail, nowMs);
    if (oldNoticeLimit.allowed) {
      recordEmailChangedNotice(oldEmail, nowMs);
      const noticeRendered = renderEmailChangedTemplate();
      try {
        const adapter = createMailAdapter();
        await adapter.sendMail({
          to: oldEmail,
          subject: noticeRendered.subject,
          text: noticeRendered.text,
          html: noticeRendered.html,
        });
      } catch (err: any) {
        console.error(`[Mail] Failed to send email changed notice to old address: ${err?.constructor?.name || 'Error'}`);
      }
    }
  }

  return { status: 'check_inbox' };
}
