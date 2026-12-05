import { API_BASE_URL } from '../../lib/api.js';

export interface AuthUser {
  id: string;
  username: string;
  role: 'admin' | 'user';
  email?: string | null;
  emailVerified?: boolean | null;
  created_at?: string;
}

export interface AuthConfigResponse {
  enforced: boolean;
  signupEnabled: boolean;
  emailRequired: boolean;
}

export type SignupResult =
  | { user: AuthUser; status?: never }
  | { status: 'check_inbox'; user?: never };

export class AuthApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public retryAfterSeconds?: number
  ) {
    super(message);
    this.name = 'AuthApiError';
  }
}

function parseErrorCode(errorText: string): string | undefined {
  const match = errorText.match(/\[([A-Z0-9_]+)\]/);
  return match ? match[1] : undefined;
}

function parseRetryAfter(res: Response): number | undefined {
  const raw = res.headers.get('Retry-After') || res.headers.get('retry-after');
  if (raw) {
    const parsed = parseInt(raw, 10);
    if (!isNaN(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return undefined;
}

/**
 * GET /api/auth/config
 * Returns public configuration for auth bootstrap: { enforced, signupEnabled, emailRequired }
 */
export async function fetchAuthConfig(signal?: AbortSignal): Promise<AuthConfigResponse> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/auth/config`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
      signal,
    });

    if (!res.ok) {
      return { enforced: false, signupEnabled: true, emailRequired: false };
    }

    const json = await res.json().catch(() => null);
    if (json && json.data) {
      return {
        enforced: Boolean(json.data.enforced),
        signupEnabled: json.data.signupEnabled !== false,
        emailRequired: Boolean(json.data.emailRequired),
      };
    }
    return { enforced: false, signupEnabled: true, emailRequired: false };
  } catch {
    return { enforced: false, signupEnabled: true, emailRequired: false };
  }
}

/**
 * GET /api/auth/me
 * Returns current authenticated user or null if not authenticated (401).
 */
export async function fetchAuthMe(signal?: AbortSignal): Promise<AuthUser | null> {
  const res = await fetch(`${API_BASE_URL}/api/auth/me`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
    signal,
  });

  if (res.status === 401) {
    return null;
  }

  if (!res.ok) {
    const json = await res.json().catch(() => null);
    const msg = json?.error || `Request failed with status ${res.status}`;
    const code = parseErrorCode(msg);
    throw new AuthApiError(msg, res.status, code);
  }

  const json = await res.json();
  const rawUser = json.data?.user || json.data;
  if (!rawUser) return null;

  return {
    id: rawUser.id,
    username: rawUser.username,
    role: rawUser.role,
    email: rawUser.email ?? null,
    emailVerified: rawUser.emailVerified ?? (rawUser.email_verified_at ? true : (rawUser.email ? false : null)),
    created_at: rawUser.created_at,
  };
}

/**
 * POST /api/auth/signup
 * Registers a new user. If email is provided, backend responds with 202 { status: "check_inbox" }.
 * If no email is provided (and EMAIL_REQUIRED_AT_SIGNUP=false), responds with 201 { user }.
 */
export async function submitSignup(
  username: string,
  password: string,
  email?: string,
  signal?: AbortSignal
): Promise<SignupResult> {
  const bodyPayload: Record<string, string> = { username, password };
  if (email && email.trim().length > 0) {
    bodyPayload.email = email.trim();
  }

  const res = await fetch(`${API_BASE_URL}/api/auth/signup`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    credentials: 'same-origin',
    body: JSON.stringify(bodyPayload),
    signal,
  });

  const retryAfterSeconds = parseRetryAfter(res);
  const json = await res.json().catch(() => null);

  if (!res.ok) {
    const msg = json?.error || `Signup failed with status ${res.status}`;
    const code = parseErrorCode(msg);
    throw new AuthApiError(msg, res.status, code, retryAfterSeconds);
  }

  if (res.status === 202 || json?.data?.status === 'check_inbox') {
    return { status: 'check_inbox' };
  }

  return { user: (json.data?.user || json.data) as AuthUser };
}

/**
 * POST /api/auth/login
 * Logs in existing user.
 */
export async function submitLogin(
  username: string,
  password: string,
  signal?: AbortSignal
): Promise<{ user: AuthUser }> {
  const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    credentials: 'same-origin',
    body: JSON.stringify({ username, password }),
    signal,
  });

  const retryAfterSeconds = parseRetryAfter(res);
  const json = await res.json().catch(() => null);

  if (!res.ok) {
    const msg = json?.error || `Login failed with status ${res.status}`;
    const code = parseErrorCode(msg);
    throw new AuthApiError(msg, res.status, code, retryAfterSeconds);
  }

  const rawUser = json.data?.user || json.data;
  const user: AuthUser = {
    id: rawUser.id,
    username: rawUser.username,
    role: rawUser.role,
    email: rawUser.email ?? null,
    emailVerified: rawUser.emailVerified ?? (rawUser.email_verified_at ? true : (rawUser.email ? false : null)),
    created_at: rawUser.created_at,
  };

  return { user };
}

/**
 * POST /api/auth/logout
 * Revokes current session and clears cookie.
 */
export async function submitLogout(signal?: AbortSignal): Promise<void> {
  await fetch(`${API_BASE_URL}/api/auth/logout`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    credentials: 'same-origin',
    signal,
  }).catch(() => null);
}

/**
 * POST /api/auth/verify-email
 * Verifies email using 64-hex token from fragment.
 */
export async function submitVerifyEmail(
  token: string,
  signal?: AbortSignal
): Promise<{ verified: boolean }> {
  const res = await fetch(`${API_BASE_URL}/api/auth/verify-email`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    credentials: 'same-origin',
    body: JSON.stringify({ token }),
    signal,
  });

  const retryAfterSeconds = parseRetryAfter(res);
  const json = await res.json().catch(() => null);

  if (!res.ok) {
    const msg = json?.error || `Verification failed with status ${res.status}`;
    const code = parseErrorCode(msg);
    throw new AuthApiError(msg, res.status, code, retryAfterSeconds);
  }

  return { verified: Boolean(json?.data?.verified) };
}

/**
 * POST /api/auth/resend-verification
 * Resends verification email to the logged-in user.
 */
export async function submitResendVerification(
  signal?: AbortSignal
): Promise<{ sent: boolean; retryAfterSeconds?: number }> {
  const res = await fetch(`${API_BASE_URL}/api/auth/resend-verification`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    credentials: 'same-origin',
    signal,
  });

  const retryAfterSeconds = parseRetryAfter(res);
  const json = await res.json().catch(() => null);

  if (!res.ok) {
    const msg = json?.error || `Failed to resend verification with status ${res.status}`;
    const code = parseErrorCode(msg);
    throw new AuthApiError(msg, res.status, code, retryAfterSeconds);
  }

  return { sent: Boolean(json?.data?.sent), retryAfterSeconds };
}

/**
 * POST /api/auth/forgot-password
 * Requests password reset link. Always returns { status: "check_inbox" } on 200.
 */
export async function submitForgotPassword(
  email: string,
  signal?: AbortSignal
): Promise<{ status: string }> {
  const res = await fetch(`${API_BASE_URL}/api/auth/forgot-password`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    credentials: 'same-origin',
    body: JSON.stringify({ email }),
    signal,
  });

  const retryAfterSeconds = parseRetryAfter(res);
  const json = await res.json().catch(() => null);

  if (!res.ok) {
    const msg = json?.error || `Request failed with status ${res.status}`;
    const code = parseErrorCode(msg);
    throw new AuthApiError(msg, res.status, code, retryAfterSeconds);
  }

  return { status: json?.data?.status || 'check_inbox' };
}

/**
 * POST /api/auth/reset-password
 * Resets user password using reset token and new password.
 */
export async function submitResetPassword(
  token: string,
  newPassword: string,
  signal?: AbortSignal
): Promise<{ reset: boolean }> {
  const res = await fetch(`${API_BASE_URL}/api/auth/reset-password`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    credentials: 'same-origin',
    body: JSON.stringify({ token, newPassword }),
    signal,
  });

  const retryAfterSeconds = parseRetryAfter(res);
  const json = await res.json().catch(() => null);

  if (!res.ok) {
    const msg = json?.error || `Password reset failed with status ${res.status}`;
    const code = parseErrorCode(msg);
    throw new AuthApiError(msg, res.status, code, retryAfterSeconds);
  }

  return { reset: Boolean(json?.data?.reset) };
}

/**
 * POST /api/auth/email
 * Changes user email, requiring current password.
 */
export async function submitChangeEmail(
  newEmail: string,
  currentPassword: string,
  signal?: AbortSignal
): Promise<{ status: 'no_change' | 'check_inbox' }> {
  const res = await fetch(`${API_BASE_URL}/api/auth/email`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    credentials: 'same-origin',
    body: JSON.stringify({ newEmail, currentPassword }),
    signal,
  });

  const retryAfterSeconds = parseRetryAfter(res);
  const json = await res.json().catch(() => null);

  if (!res.ok) {
    const msg = json?.error || `Email change failed with status ${res.status}`;
    const code = parseErrorCode(msg);
    throw new AuthApiError(msg, res.status, code, retryAfterSeconds);
  }

  return { status: (json?.data?.status || 'check_inbox') as 'no_change' | 'check_inbox' };
}

/**
 * POST /api/auth/password
 * Changes user password, requiring current password.
 */
export async function submitChangePassword(
  currentPassword: string,
  newPassword: string,
  signal?: AbortSignal
): Promise<{ success: boolean }> {
  const res = await fetch(`${API_BASE_URL}/api/auth/password`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    credentials: 'same-origin',
    body: JSON.stringify({ currentPassword, newPassword }),
    signal,
  });

  const retryAfterSeconds = parseRetryAfter(res);
  const json = await res.json().catch(() => null);

  if (!res.ok) {
    const msg = json?.error || `Password change failed with status ${res.status}`;
    const code = parseErrorCode(msg);
    throw new AuthApiError(msg, res.status, code, retryAfterSeconds);
  }

  return { success: true };
}
