/**
 * errorMessages - Plain English translations for authentication and authorization errors.
 * Never displays raw backend codes or bracketed [CODE] tags to users.
 */

export interface ErrorFormatOptions {
  retryAfterSeconds?: number;
  context?: 'login' | 'current_password' | 'password_change' | 'email_change' | 'general';
}

const STATIC_CODE_MESSAGES: Record<string, string> = {
  AUTH_REQUIRED: 'Please log in to continue.',
  USERNAME_TAKEN: 'This username is already taken. Please choose another.',
  SIGNUP_DISABLED: 'Account registration is currently disabled.',
  CSRF_BLOCKED: 'Request verification failed. Please refresh the page and try again.',
  VALIDATION_ERROR: 'Please check your input and try again.',
  PUBLIC_PROJECT_READONLY: 'This sample project is read-only.',
  PROJECT_NOT_FOUND: 'Project not found.',
  FORBIDDEN: 'You do not have permission to perform this action.',
  NETWORK_ERROR: 'Backend is not reachable. Please check your connection.',

  // Email verification and password reset error codes (Prompts E2-E4)
  EMAIL_INVALID: 'Please enter a valid email address.',
  EMAIL_TOKEN_INVALID: 'This link is invalid or has expired.',
  EMAIL_NOT_VERIFIED: 'Please verify your email to upload projects and use AI features.',
};

export function getAuthErrorMessage(
  codeOrMessage: unknown,
  options?: ErrorFormatOptions
): string {
  if (!codeOrMessage) {
    return 'Something went wrong. Please try again.';
  }

  let text = '';
  if (typeof codeOrMessage === 'string') {
    text = codeOrMessage;
  } else if (typeof codeOrMessage === 'object' && codeOrMessage !== null) {
    const obj = codeOrMessage as Record<string, any>;
    text = obj.code || obj.message || '';
  }

  // Extract bracketed code if present (e.g. "Login required [AUTH_REQUIRED]")
  let code = '';
  const match = text.match(/\[([A-Z0-9_]+)\]/);
  if (match) {
    code = match[1];
  } else {
    // If text itself is a known code or starts with one
    code = text.trim();
  }

  // Credentials mismatch context
  if (code === 'AUTH_INVALID_CREDENTIALS' || text.includes('AUTH_INVALID_CREDENTIALS')) {
    if (
      options?.context === 'current_password' ||
      options?.context === 'password_change' ||
      options?.context === 'email_change'
    ) {
      return 'Current password is incorrect.';
    }
    return 'Incorrect username or password.';
  }

  // Rate limiting with Retry-After handling (supports both AUTH_RATE_LIMITED and EMAIL_RATE_LIMITED)
  if (
    code === 'AUTH_RATE_LIMITED' ||
    code === 'EMAIL_RATE_LIMITED' ||
    text.includes('AUTH_RATE_LIMITED') ||
    text.includes('EMAIL_RATE_LIMITED')
  ) {
    const retry = options?.retryAfterSeconds;
    if (typeof retry === 'number' && retry > 0) {
      if (retry < 60) {
        return `Too many attempts. Please try again in ${retry} second${retry === 1 ? '' : 's'}.`;
      }
      const minutes = Math.ceil(retry / 60);
      return `Too many attempts. Please try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
    }
    return 'Too many attempts. Please try again in a few minutes.';
  }

  if (STATIC_CODE_MESSAGES[code]) {
    return STATIC_CODE_MESSAGES[code];
  }

  // Check if text starts with known message patterns
  if (text.toLowerCase().includes('network') || text.toLowerCase().includes('failed to fetch')) {
    return STATIC_CODE_MESSAGES.NETWORK_ERROR;
  }

  // Strip any raw [CODE] tags from message if returning fallback
  const cleaned = text.replace(/\[[A-Z0-9_]+\]/g, '').trim();
  if (cleaned && !cleaned.includes('{') && cleaned.length < 120) {
    return cleaned;
  }

  return 'Something went wrong. Please try again.';
}
