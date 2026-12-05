/**
 * In-memory rate limiters for authentication endpoints.
 * Note: These counters reset upon server restart or redeploy.
 */

interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

const loginIpAttempts = new Map<string, number[]>();
const loginUserFailures = new Map<string, number[]>();
const signupIpAttempts = new Map<string, number[]>();

export function checkLoginIpLimit(ip: string): RateLimitResult {
  const now = Date.now();
  const windowMs = 60 * 1000; // 1 minute
  const maxAttempts = 10;

  const timestamps = (loginIpAttempts.get(ip) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxAttempts) {
    const oldest = timestamps[0];
    const retryAfter = Math.ceil((oldest + windowMs - now) / 1000);
    return { allowed: false, retryAfterSeconds: Math.max(1, retryAfter) };
  }
  timestamps.push(now);
  loginIpAttempts.set(ip, timestamps);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function checkLoginUserLimit(username: string): RateLimitResult {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000; // 15 minutes
  const maxFailures = 5;
  const key = username.trim().toLowerCase();

  const timestamps = (loginUserFailures.get(key) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxFailures) {
    const oldest = timestamps[0];
    const retryAfter = Math.ceil((oldest + windowMs - now) / 1000);
    return { allowed: false, retryAfterSeconds: Math.max(1, retryAfter) };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

export function recordLoginFailure(username: string): void {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const key = username.trim().toLowerCase();

  const timestamps = (loginUserFailures.get(key) || []).filter((t) => now - t < windowMs);
  timestamps.push(now);
  loginUserFailures.set(key, timestamps);
}

export function resetLoginUserFailures(username: string): void {
  const key = username.trim().toLowerCase();
  loginUserFailures.delete(key);
}

export function checkSignupIpLimit(ip: string): RateLimitResult {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000; // 1 hour
  const maxAttempts = 5;

  const timestamps = (signupIpAttempts.get(ip) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxAttempts) {
    const oldest = timestamps[0];
    const retryAfter = Math.ceil((oldest + windowMs - now) / 1000);
    return { allowed: false, retryAfterSeconds: Math.max(1, retryAfter) };
  }
  timestamps.push(now);
  signupIpAttempts.set(ip, timestamps);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function resetAuthRateLimitersForTest(): void {
  loginIpAttempts.clear();
  loginUserFailures.clear();
  signupIpAttempts.clear();
}
