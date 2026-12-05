/**
 * Built-in list of well-known disposable / temporary email domains.
 * Note: marked as NOT VERIFIED as exhaustive; covers common disposable services.
 */
export const DISPOSABLE_EMAIL_DOMAINS: ReadonlySet<string> = new Set([
  'mailinator.com',
  'tempmail.com',
  '10minutemail.com',
  'guerrillamail.com',
  'sharklasers.com',
  'throwawaymail.com',
  'yopmail.com',
  'getairmail.com',
  'dispostable.com',
  'trashmail.com',
  'fakemailgenerator.com',
  'temp-mail.org',
  'nada.ltd',
  'mohmal.com',
  'crazymailing.com',
  'generator.email',
  'inboxkitten.com',
  'mytemp.email',
  'burnermail.io',
  'maildrop.cc',
  'fakeinbox.com',
  'trashmail.net',
  'harakirimail.com',
  'emailondeck.com',
  'minuteinbox.com',
  'tempail.com',
  'disposablemail.com',
  'tempr.email',
  'dropmail.me',
  'guerrillamailblock.com',
  'pokemail.net',
  'spam4.me'
]);

export interface EmailValidationResult {
  valid: boolean;
  normalized?: string;
  error?: string;
}

export interface EmailValidationOptions {
  blockDisposable?: boolean;
}

/**
 * Normalizes and validates an email address.
 * 1. Checks for null/undefined/type string
 * 2. Rejects CRLF characters (header injection protection)
 * 3. Trims and lowercases
 * 4. Verifies length (<= 254 per RFC 5321)
 * 5. Verifies basic syntax: exactly one '@', non-empty parts, dot in domain, no whitespace
 * 6. Checks against disposable email domain blocklist (when enabled)
 */
export function normalizeEmail(
  rawEmail: unknown,
  options?: EmailValidationOptions
): EmailValidationResult {
  if (typeof rawEmail !== 'string') {
    return { valid: false, error: 'Email must be a string' };
  }

  // Reject header injection characters (CR / LF) immediately
  if (/[\r\n]/.test(rawEmail)) {
    return { valid: false, error: 'Email contains invalid characters' };
  }

  const trimmed = rawEmail.trim().toLowerCase();

  // Reject whitespace within email address
  if (/\s/.test(trimmed)) {
    return { valid: false, error: 'Email must not contain spaces' };
  }

  if (trimmed.length === 0) {
    return { valid: false, error: 'Email cannot be empty' };
  }

  if (trimmed.length > 254) {
    return { valid: false, error: 'Email exceeds maximum allowed length of 254 characters' };
  }

  const parts = trimmed.split('@');
  if (parts.length !== 2) {
    return { valid: false, error: 'Email must contain exactly one @ symbol' };
  }

  const [localPart, domainPart] = parts;

  if (localPart.length === 0) {
    return { valid: false, error: 'Email local part cannot be empty' };
  }

  if (domainPart.length === 0) {
    return { valid: false, error: 'Email domain part cannot be empty' };
  }

  // Domain checks: must contain at least one '.', no leading/trailing dot, no consecutive dots
  if (
    !domainPart.includes('.') ||
    domainPart.startsWith('.') ||
    domainPart.endsWith('.') ||
    domainPart.includes('..')
  ) {
    return { valid: false, error: 'Email domain is invalid' };
  }

  // TLD must be at least 2 characters
  const domainSegments = domainPart.split('.');
  const tld = domainSegments[domainSegments.length - 1];
  if (tld.length < 2) {
    return { valid: false, error: 'Email top-level domain must be at least 2 characters' };
  }

  // Disposable domain blocklist check
  const shouldBlockDisposable =
    options?.blockDisposable ??
    (process.env.DISPOSABLE_EMAIL_BLOCK !== 'false');

  if (shouldBlockDisposable && DISPOSABLE_EMAIL_DOMAINS.has(domainPart)) {
    return {
      valid: false,
      error: 'Disposable email addresses are not permitted'
    };
  }

  return {
    valid: true,
    normalized: `${localPart}@${domainPart}`
  };
}

export const normalizeEmailAddress = normalizeEmail;

