interface SlidingWindowRecord {
  timestamps: number[];
}

// In-memory rate limiting structures
// All rate limiters are per-process and reset upon server restart.
const mailAddressLimits = new Map<string, SlidingWindowRecord>();
const mailIpLimits = new Map<string, SlidingWindowRecord>();
const alreadyExistsMailLimits = new Map<string, SlidingWindowRecord>();
const resendUserLimits = new Map<string, SlidingWindowRecord>();
const verifyTokenIpLimits = new Map<string, SlidingWindowRecord>();
const forgotPasswordIpLimits = new Map<string, SlidingWindowRecord>();
const resetPasswordIpLimits = new Map<string, SlidingWindowRecord>();
const emailChangeUserLimits = new Map<string, SlidingWindowRecord>();
const emailChangedNoticeLimits = new Map<string, SlidingWindowRecord>();

const ONE_HOUR_MS = 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds?: number;
}

function checkSlidingLimit(
  map: Map<string, SlidingWindowRecord>,
  key: string,
  maxAttempts: number,
  windowMs: number,
  nowMs: number = Date.now()
): RateLimitResult {
  const record = map.get(key) || { timestamps: [] };
  const cutoff = nowMs - windowMs;
  record.timestamps = record.timestamps.filter((ts) => ts > cutoff);

  if (record.timestamps.length >= maxAttempts) {
    const oldest = record.timestamps[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
    map.set(key, record);
    return { allowed: false, retryAfterSeconds };
  }

  map.set(key, record);
  return { allowed: true };
}

function recordAttempt(
  map: Map<string, SlidingWindowRecord>,
  key: string,
  nowMs: number = Date.now()
): void {
  const record = map.get(key) || { timestamps: [] };
  record.timestamps.push(nowMs);
  map.set(key, record);
}

/**
 * Mail send limits: max 3 verification/reset mails per address per hour
 */
export function checkMailAddressLimit(email: string, nowMs: number = Date.now()): RateLimitResult {
  return checkSlidingLimit(mailAddressLimits, email.toLowerCase(), 3, ONE_HOUR_MS, nowMs);
}

export function recordMailSentToAddress(email: string, nowMs: number = Date.now()): void {
  recordAttempt(mailAddressLimits, email.toLowerCase(), nowMs);
}

/**
 * Mail send limits: max 10 verification mails per IP per hour
 */
export function checkMailIpLimit(ip: string, nowMs: number = Date.now()): RateLimitResult {
  return checkSlidingLimit(mailIpLimits, ip, 10, ONE_HOUR_MS, nowMs);
}

export function recordMailSentToIp(ip: string, nowMs: number = Date.now()): void {
  recordAttempt(mailIpLimits, ip, nowMs);
}

/**
 * Account already exists email limit: max 1 per address per hour
 */
export function checkAlreadyExistsMailLimit(email: string, nowMs: number = Date.now()): RateLimitResult {
  return checkSlidingLimit(alreadyExistsMailLimits, email.toLowerCase(), 1, ONE_HOUR_MS, nowMs);
}

export function recordAlreadyExistsMail(email: string, nowMs: number = Date.now()): void {
  recordAttempt(alreadyExistsMailLimits, email.toLowerCase(), nowMs);
}

/**
 * Resend verification limits:
 * - Cooldown of 60s since last resend
 * - Max 5 resends per user per hour
 */
export function checkResendUserLimit(userId: string, nowMs: number = Date.now()): RateLimitResult {
  const record = resendUserLimits.get(userId) || { timestamps: [] };
  const cutoff = nowMs - ONE_HOUR_MS;
  record.timestamps = record.timestamps.filter((ts) => ts > cutoff);

  // 1. Check cooldown (60 seconds)
  if (record.timestamps.length > 0) {
    const lastAttempt = record.timestamps[record.timestamps.length - 1];
    const diff = nowMs - lastAttempt;
    if (diff < RESEND_COOLDOWN_MS) {
      const retryAfterSeconds = Math.max(1, Math.ceil((RESEND_COOLDOWN_MS - diff) / 1000));
      return { allowed: false, retryAfterSeconds };
    }
  }

  // 2. Check max 5 per hour
  if (record.timestamps.length >= 5) {
    const oldest = record.timestamps[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + ONE_HOUR_MS - nowMs) / 1000));
    return { allowed: false, retryAfterSeconds };
  }

  resendUserLimits.set(userId, record);
  return { allowed: true };
}

export function recordResendAttempt(userId: string, nowMs: number = Date.now()): void {
  recordAttempt(resendUserLimits, userId, nowMs);
}

/**
 * Verify token endpoint rate limit: max 20 per hour per IP
 */
export function checkVerifyTokenIpLimit(ip: string, nowMs: number = Date.now()): RateLimitResult {
  return checkSlidingLimit(verifyTokenIpLimits, ip, 20, ONE_HOUR_MS, nowMs);
}

export function recordVerifyTokenAttempt(ip: string, nowMs: number = Date.now()): void {
  recordAttempt(verifyTokenIpLimits, ip, nowMs);
}

/**
 * Forgot password endpoint rate limit: max 5 per hour per IP
 */
export function checkForgotPasswordIpLimit(ip: string, nowMs: number = Date.now()): RateLimitResult {
  return checkSlidingLimit(forgotPasswordIpLimits, ip, 5, ONE_HOUR_MS, nowMs);
}

export function recordForgotPasswordIp(ip: string, nowMs: number = Date.now()): void {
  recordAttempt(forgotPasswordIpLimits, ip, nowMs);
}

/**
 * Reset password endpoint rate limit: max 10 per hour per IP
 */
export function checkResetPasswordIpLimit(ip: string, nowMs: number = Date.now()): RateLimitResult {
  return checkSlidingLimit(resetPasswordIpLimits, ip, 10, ONE_HOUR_MS, nowMs);
}

export function recordResetPasswordIp(ip: string, nowMs: number = Date.now()): void {
  recordAttempt(resetPasswordIpLimits, ip, nowMs);
}

/**
 * Email change limit: max 5 per hour per user
 */
export function checkEmailChangeUserLimit(userId: string, nowMs: number = Date.now()): RateLimitResult {
  return checkSlidingLimit(emailChangeUserLimits, userId, 5, ONE_HOUR_MS, nowMs);
}

export function recordEmailChangeUser(userId: string, nowMs: number = Date.now()): void {
  recordAttempt(emailChangeUserLimits, userId, nowMs);
}

/**
 * Email changed notice to old address: max 1 per hour per address
 */
export function checkEmailChangedNoticeLimit(email: string, nowMs: number = Date.now()): RateLimitResult {
  return checkSlidingLimit(emailChangedNoticeLimits, email.toLowerCase(), 1, ONE_HOUR_MS, nowMs);
}

export function recordEmailChangedNotice(email: string, nowMs: number = Date.now()): void {
  recordAttempt(emailChangedNoticeLimits, email.toLowerCase(), nowMs);
}

/**
 * Test helper to reset in-memory maps
 */
export function resetMailRateLimitsForTest(): void {
  mailAddressLimits.clear();
  mailIpLimits.clear();
  alreadyExistsMailLimits.clear();
  resendUserLimits.clear();
  verifyTokenIpLimits.clear();
  forgotPasswordIpLimits.clear();
  resetPasswordIpLimits.clear();
  emailChangeUserLimits.clear();
  emailChangedNoticeLimits.clear();
}
