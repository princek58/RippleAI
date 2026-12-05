import type { Request, Response, NextFunction } from 'express';
import config from '../../config.js';
import type { AuthUser, UserRecord } from '../../types.js';
import { sendError } from '../../utils/response.js';

export interface VerificationPolicyOptions {
  accountsEnforced: boolean;
}

export type PolicyUser = Partial<AuthUser & UserRecord> | null | undefined;

/**
 * Pure verification policy function.
 *
 * Evaluation rules:
 * 1. Returns false when accounts are not enforced.
 * 2. Returns false when user is null/undefined (unauthenticated requests are handled by auth middleware).
 * 3. Returns false for role 'admin' (administrators are never blocked).
 * 4. Returns false for legacy accounts where email is NULL / undefined / empty string.
 * 5. Returns true ONLY when email is present AND email_verified_at is NULL (unverified account).
 * 6. Returns false when email is present AND email_verified_at is non-null (verified account).
 */
export function requiresVerifiedEmail(
  user: PolicyUser,
  options: VerificationPolicyOptions
): boolean {
  if (!options.accountsEnforced) {
    return false;
  }

  if (!user) {
    return false;
  }

  if (user.role === 'admin') {
    return false;
  }

  // Legacy user exemption: existing users from before email verification have email IS NULL
  if (user.email === null || user.email === undefined || user.email === '') {
    return false;
  }

  // If email is set, requires verification if email_verified_at is null/undefined
  return user.email_verified_at === null || user.email_verified_at === undefined;
}

/**
 * Express middleware for routes that require a verified email address.
 * Defined here for E2; unattached to any route until E3.
 */
export function requireVerifiedEmail(req: Request, res: Response, next: NextFunction) {
  const user = (req as any).user as PolicyUser;
  const isBlocked = requiresVerifiedEmail(user, {
    accountsEnforced: config.accountsEnforced,
  });

  if (isBlocked) {
    return sendError(
      res,
      'Please verify your email first',
      403,
      'EMAIL_NOT_VERIFIED'
    );
  }

  return next();
}
