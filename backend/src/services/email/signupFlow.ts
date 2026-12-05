import type Database from 'better-sqlite3';
import { getDatabase } from '../../db/connection.js';
import config from '../../config.js';
import {
  findUserByUsername,
  findUserByEmail,
  createUser,
  hashPassword,
} from '../auth/authService.js';
import { normalizeEmail } from './emailAddress.js';
import { createEmailToken } from './tokenService.js';
import { createMailAdapter } from './adapters/factory.js';
import {
  renderVerifyEmailTemplate,
  renderAccountAlreadyExistsTemplate,
} from './templates.js';
import {
  checkMailAddressLimit,
  recordMailSentToAddress,
  checkMailIpLimit,
  recordMailSentToIp,
  checkAlreadyExistsMailLimit,
  recordAlreadyExistsMail,
} from './mailRateLimiter.js';
import { opportunisticPurgeUnverifiedUsers } from './purgeUnverified.js';

export interface SignupWithEmailOptions {
  username: string;
  password: string;
  email: string;
  ip: string;
  customDb?: Database.Database;
  nowMs?: number;
}

export type SignupWithEmailResult =
  | { success: true; status: 'check_inbox' }
  | { success: false; status: 400; code: 'EMAIL_INVALID'; error: string }
  | { success: false; status: 409; code: 'USERNAME_TAKEN'; error: string };

/**
 * Handles user registration when an email address is provided:
 * 1. Validates and normalizes email (blocks disposable domains if DISPOSABLE_EMAIL_BLOCK=true).
 * 2. Runs opportunistic purge of old unverified accounts (at most 1/hr).
 * 3. Checks if email is already registered:
 *    - If already registered: does dummy password hash work (timing parity), sends "account already exists"
 *      email (at most 1/hr), creates nothing, and returns 202 check_inbox.
 * 4. Checks if username is taken:
 *    - If username taken: returns 409 USERNAME_TAKEN.
 * 5. If new email and available username:
 *    - Hashes password, creates unverified user with email_verified_at = NULL.
 *    - Creates verification token (SHA-256 in DB, raw in URL fragment).
 *    - Sends verification email via mail adapter (rate-limited to 3/hr per address, 10/hr per IP).
 *    - Returns 202 check_inbox with NO session cookie.
 */
export async function handleSignupWithEmail(
  options: SignupWithEmailOptions
): Promise<SignupWithEmailResult> {
  const db = options.customDb || getDatabase();
  const nowMs = options.nowMs ?? Date.now();

  // 1. Validate & normalize email
  const blockDisposable = config.disposableEmailBlock;
  const normResult = normalizeEmail(options.email, { blockDisposable });
  if (!normResult.valid || !normResult.normalized) {
    return {
      success: false,
      status: 400,
      code: 'EMAIL_INVALID',
      error: 'Invalid email address [EMAIL_INVALID]',
    };
  }

  const normalizedEmail = normResult.normalized;

  // 2. Opportunistic purge of abandoned unverified accounts (>7 days, no projects)
  opportunisticPurgeUnverifiedUsers({ customDb: db, nowMs });

  // 3. Check if email already registered
  const existingByEmail = findUserByEmail(normalizedEmail, db);

  if (existingByEmail) {
    // Timing parity: execute the same password hashing work
    await hashPassword(options.password);

    // Send "account already exists" email at most 1 per address per hour
    const canSend = checkAlreadyExistsMailLimit(normalizedEmail, nowMs).allowed;
    if (canSend) {
      recordAlreadyExistsMail(normalizedEmail, nowMs);
      const template = renderAccountAlreadyExistsTemplate();
      try {
        const adapter = createMailAdapter();
        await adapter.sendMail({
          to: normalizedEmail,
          subject: template.subject,
          text: template.text,
          html: template.html,
          kind: 'notice',
        });
      } catch (err: any) {
        // Never leak details into error response or log secrets
        console.error(`[MailError] Failed to send account-exists email: ${err?.constructor?.name || 'MailDeliveryError'}`);
      }
    }

    return { success: true, status: 'check_inbox' };
  }

  // 4. Check if username is taken (new email with taken username returns 409)
  const normalizedUsername = options.username.trim().toLowerCase();
  const existingByUsername = findUserByUsername(normalizedUsername, db);
  if (existingByUsername) {
    return {
      success: false,
      status: 409,
      code: 'USERNAME_TAKEN',
      error: 'Username already taken [USERNAME_TAKEN]',
    };
  }

  // 5. Create new unverified user
  const passwordHash = await hashPassword(options.password);
  const user = createUser(normalizedUsername, passwordHash, normalizedEmail, db);

  // 6. Generate verification token
  const tokenResult = createEmailToken({
    userId: user.id,
    kind: 'verify',
    emailAtIssue: normalizedEmail,
    requestedIp: options.ip,
    customDb: db,
    now: nowMs,
    publicBaseUrl: config.publicBaseUrl,
    nodeEnv: config.nodeEnv,
  });

  // 7. Send verification email (checked against address & IP limiters)
  const canSendAddress = checkMailAddressLimit(normalizedEmail, nowMs).allowed;
  const canSendIp = checkMailIpLimit(options.ip, nowMs).allowed;

  if (canSendAddress && canSendIp) {
    recordMailSentToAddress(normalizedEmail, nowMs);
    recordMailSentToIp(options.ip, nowMs);

    const template = renderVerifyEmailTemplate({
      link: tokenResult.link,
      expiresText: '24 hours',
    });

    try {
      const adapter = createMailAdapter();
      await adapter.sendMail({
        to: normalizedEmail,
        subject: template.subject,
        text: template.text,
        html: template.html,
        kind: 'verify',
      });
    } catch (err: any) {
      // Must not leak token, email, or keys
      console.error(`[MailError] Failed to send verify email: ${err?.constructor?.name || 'MailDeliveryError'}`);
    }
  }

  return { success: true, status: 'check_inbox' };
}
