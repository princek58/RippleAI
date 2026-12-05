import { Router, type Request, type Response, type NextFunction } from 'express';
import { sendSuccess, sendError } from '../utils/response.js';
import { parseCookies } from '../middleware/auth.js';
import { isOriginAllowed } from '../middleware/security.js';
import { config } from '../config.js';
import {
  validateUsername,
  validatePassword,
  hashPassword,
  verifyPassword,
  findUserByUsername,
  findUserById,
  createUser,
  createSession,
  validateSession,
  revokeSession,
  updateUserLastLogin,
  opportunisticCleanupExpiredSessions,
  DUMMY_HASH,
  hashToken,
  changePassword,
  PasswordChangeError,
  verifyUserEmail,
} from '../services/auth/authService.js';
import {
  checkLoginIpLimit,
  checkLoginUserLimit,
  recordLoginFailure,
  resetLoginUserFailures,
  checkSignupIpLimit
} from '../services/auth/rateLimiter.js';
import {
  handleSignupWithEmail,
  checkVerifyTokenIpLimit,
  recordVerifyTokenAttempt,
  checkResendUserLimit,
  recordResendAttempt,
  checkMailAddressLimit,
  recordMailSentToAddress,
  checkMailIpLimit,
  recordMailSentToIp,
  consumeEmailToken,
  createEmailToken,
  renderVerifyEmailTemplate,
  createMailAdapter,
  requestPasswordReset,
  resetPasswordWithToken,
  PasswordResetError,
  changeUserEmail,
  EmailChangeError,
} from '../services/email/index.js';

const authRouter = Router();

/**
 * Basic CSRF protection for authentication POST routes.
 * Requires Content-Type application/json.
 * If Origin header is present, origin host must match Host header.
 */
function authCsrfProtection(req: Request, res: Response, next: NextFunction) {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return sendError(res, 'Content-Type must be application/json [VALIDATION_ERROR]', 400);
  }

  const origin = req.headers.origin;
  if (origin !== undefined) {
    if (!origin || !isOriginAllowed(origin, req)) {
      return sendError(res, 'Origin not allowed [CSRF_BLOCKED]', 403);
    }
  }

  next();
}

/**
 * GET /api/auth/config
 * Returns public configuration for frontend auth bootstrap:
 * { enforced: boolean, signupEnabled: boolean, emailRequired: boolean }
 * Contains no secrets, no user data.
 */
authRouter.get('/config', (_req: Request, res: Response) => {
  return sendSuccess(res, {
    enforced: config.accountsEnforced,
    signupEnabled: config.signupEnabled,
    emailRequired: config.emailRequiredAtSignup,
  });
});

/**
 * POST /api/auth/signup
 * Body: { username, password }
 * Creates new user and sets 'ripple_user_session' cookie.
 */
authRouter.post('/signup', authCsrfProtection, async (req: Request, res: Response) => {
  if (!config.signupEnabled) {
    return sendError(res, 'Signup is currently disabled [SIGNUP_DISABLED]', 403);
  }

  const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
  const ipRate = checkSignupIpLimit(ip);
  if (!ipRate.allowed) {
    res.setHeader('Retry-After', String(ipRate.retryAfterSeconds));
    return sendError(res, 'Too many attempts [AUTH_RATE_LIMITED]', 429);
  }

  const { username, password, email } = req.body || {};

  const uVal = validateUsername(username);
  if (!uVal.valid || !uVal.normalized) {
    return sendError(res, `Validation error: ${uVal.error} [VALIDATION_ERROR]`, 400);
  }

  const pVal = validatePassword(password, uVal.normalized);
  if (!pVal.valid) {
    return sendError(res, `Validation error: ${pVal.error} [VALIDATION_ERROR]`, 400);
  }

  const hasEmailProp = req.body && 'email' in req.body && email !== undefined && email !== null;
  if (config.emailRequiredAtSignup && (!hasEmailProp || typeof email !== 'string' || email.trim().length === 0)) {
    return sendError(res, 'Email is required [EMAIL_INVALID]', 400);
  }

  if (hasEmailProp) {
    const signupResult = await handleSignupWithEmail({
      username: uVal.normalized,
      password,
      email: typeof email === 'string' ? email : '',
      ip,
    });

    if (!signupResult.success) {
      return sendError(res, signupResult.error, signupResult.status);
    }

    return res.status(202).json({
      data: { status: 'check_inbox' },
      error: null,
    });
  }

  // Legacy flow (no email supplied and EMAIL_REQUIRED_AT_SIGNUP=false)
  const existing = findUserByUsername(uVal.normalized);
  if (existing) {
    return sendError(res, 'Username already taken [USERNAME_TAKEN]', 409);
  }

  const passwordHash = await hashPassword(password);
  // Role is always 'user'; any role property in request body is ignored
  const user = createUser(uVal.normalized, passwordHash);

  const { rawToken } = await createSession(user.id, req.headers['user-agent']);

  res.cookie('ripple_user_session', rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });

  return res.status(201).json({
    data: {
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
        email: null,
        emailVerified: null,
      }
    },
    error: null
  });
});

/**
 * POST /api/auth/login
 * Body: { username, password }
 * Authenticates user and sets 'ripple_user_session' cookie.
 */
authRouter.post('/login', authCsrfProtection, async (req: Request, res: Response) => {
  const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
  const ipRate = checkLoginIpLimit(ip);
  if (!ipRate.allowed) {
    res.setHeader('Retry-After', String(ipRate.retryAfterSeconds));
    return sendError(res, 'Too many attempts [AUTH_RATE_LIMITED]', 429);
  }

  const { username, password } = req.body || {};
  if (!username || typeof username !== 'string' || !password || typeof password !== 'string') {
    return sendError(res, 'Invalid username or password format [VALIDATION_ERROR]', 400);
  }

  const normalized = username.trim().toLowerCase();

  const userRate = checkLoginUserLimit(normalized);
  if (!userRate.allowed) {
    res.setHeader('Retry-After', String(userRate.retryAfterSeconds));
    return sendError(res, 'Too many attempts [AUTH_RATE_LIMITED]', 429);
  }

  const user = findUserByUsername(normalized);

  if (!user) {
    // Run dummy scrypt verification so timing is identical for unknown vs known users
    await verifyPassword(password, DUMMY_HASH);
    recordLoginFailure(normalized);
    return sendError(res, 'Invalid username or password [AUTH_INVALID_CREDENTIALS]', 401);
  }

  const isMatch = await verifyPassword(password, user.password_hash);
  if (!isMatch) {
    recordLoginFailure(normalized);
    return sendError(res, 'Invalid username or password [AUTH_INVALID_CREDENTIALS]', 401);
  }

  // Login successful: reset failed attempt counter and update last login
  resetLoginUserFailures(normalized);
  updateUserLastLogin(user.id);
  opportunisticCleanupExpiredSessions();

  const { rawToken } = await createSession(user.id, req.headers['user-agent']);

  res.cookie('ripple_user_session', rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });

  return sendSuccess(res, {
    user: {
      id: user.id,
      username: user.username,
      role: user.role,
      email: user.email ?? null,
      emailVerified: user.email ? user.email_verified_at !== null : null,
    }
  });
});

/**
 * POST /api/auth/logout
 * Revokes current session and clears 'ripple_user_session' cookie.
 * Idempotent.
 */
authRouter.post('/logout', authCsrfProtection, async (req: Request, res: Response) => {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies['ripple_user_session'];

  if (rawToken) {
    revokeSession(rawToken);
  }

  res.clearCookie('ripple_user_session', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  });

  return sendSuccess(res, { success: true });
});

/**
 * GET /api/auth/me
 * Returns current authenticated user profile or 401 if unauthenticated.
 */
authRouter.get('/me', async (req: Request, res: Response) => {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies['ripple_user_session'];

  if (!rawToken) {
    return sendError(res, 'Login required [AUTH_REQUIRED]', 401);
  }

  const auth = await validateSession(rawToken);
  if (!auth) {
    return sendError(res, 'Login required [AUTH_REQUIRED]', 401);
  }

  return sendSuccess(res, {
    user: {
      id: auth.user.id,
      username: auth.user.username,
      role: auth.user.role,
      email: auth.user.email ?? null,
      emailVerified: auth.user.email ? auth.user.email_verified_at !== null : null,
    }
  });
});

/**
 * POST /api/auth/password
 * Body: { currentPassword, newPassword }
 * Requires a logged-in user (works whether ACCOUNTS_ENFORCED is true or false).
 * Atomically updates password hash, revokes all other sessions, and preserves current session.
 */
authRouter.post('/password', authCsrfProtection, async (req: Request, res: Response) => {
  if (!req.user) {
    return sendError(res, 'Login required [AUTH_REQUIRED]', 401);
  }

  const { currentPassword, newPassword } = req.body || {};
  if (
    typeof currentPassword !== 'string' ||
    typeof newPassword !== 'string' ||
    !currentPassword ||
    !newPassword
  ) {
    return sendError(res, 'Validation error: currentPassword and newPassword are required [VALIDATION_ERROR]', 400);
  }

  // Check per-user failure limit (5 failures per 15 minutes)
  const userRate = checkLoginUserLimit(req.user.username);
  if (!userRate.allowed) {
    res.setHeader('Retry-After', String(userRate.retryAfterSeconds));
    return sendError(res, 'Too many attempts [AUTH_RATE_LIMITED]', 429);
  }

  // Obtain current session token hash to keep this session alive
  const currentTokenHash =
    req.sessionTokenHash ||
    (() => {
      try {
        const cookies = parseCookies(req.headers.cookie);
        const raw = cookies['ripple_user_session'];
        return raw ? hashToken(raw) : null;
      } catch {
        return null;
      }
    })();

  try {
    await changePassword(
      req.user.id,
      currentTokenHash,
      currentPassword,
      newPassword
    );
    resetLoginUserFailures(req.user.username);
    return res.status(200).json({
      data: { changed: true },
      error: null
    });
  } catch (err: any) {
    if (err instanceof PasswordChangeError) {
      if (err.code === 'AUTH_INVALID_CREDENTIALS') {
        recordLoginFailure(req.user.username);
      }
      return sendError(res, err.message, err.statusCode, err.code);
    }
    return sendError(res, 'Failed to change password', 500);
  }
});

/**
 * POST /api/auth/verify-email
 * Body: { token }
 * Consumes email verification token, marks user's email as verified.
 * No login required.
 */
authRouter.post('/verify-email', authCsrfProtection, async (req: Request, res: Response) => {
  const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
  const ipLimit = checkVerifyTokenIpLimit(ip);
  if (!ipLimit.allowed) {
    res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
    return sendError(res, 'Too many verification attempts [EMAIL_RATE_LIMITED]', 429);
  }
  recordVerifyTokenAttempt(ip);

  const { token } = req.body || {};
  if (!token || typeof token !== 'string' || token.trim().length === 0) {
    return sendError(res, 'This link is invalid or has expired [EMAIL_TOKEN_INVALID]', 400);
  }

  const consumeRes = consumeEmailToken({
    rawToken: token.trim(),
    expectedKind: 'verify',
  });

  if (!consumeRes.valid || !consumeRes.userId || !consumeRes.tokenRecord) {
    return sendError(res, 'This link is invalid or has expired [EMAIL_TOKEN_INVALID]', 400);
  }

  const user = findUserById(consumeRes.userId);
  if (!user || !user.email) {
    return sendError(res, 'This link is invalid or has expired [EMAIL_TOKEN_INVALID]', 400);
  }

  // Ensure email_at_issue matches current user email
  if (
    consumeRes.tokenRecord.email_at_issue &&
    user.email.toLowerCase() !== consumeRes.tokenRecord.email_at_issue.toLowerCase()
  ) {
    return sendError(res, 'This link is invalid or has expired [EMAIL_TOKEN_INVALID]', 400);
  }

  verifyUserEmail(user.id);

  return res.status(200).json({
    data: { verified: true },
    error: null,
  });
});

/**
 * POST /api/auth/resend-verification
 * Body: {} (no body required)
 * Resends verification email to currently logged in user if unverified.
 * Login required (uses req.user attached by attachUser middleware).
 */
authRouter.post('/resend-verification', authCsrfProtection, async (req: Request, res: Response) => {
  if (!req.user) {
    return sendError(res, 'Login required [AUTH_REQUIRED]', 401);
  }

  // Refresh current user record from database
  const user = findUserById(req.user.id);
  if (!user || !user.email || user.email_verified_at !== null) {
    return res.status(200).json({
      data: { sent: false },
      error: null,
    });
  }

  const userLimit = checkResendUserLimit(user.id);
  if (!userLimit.allowed) {
    res.setHeader('Retry-After', String(userLimit.retryAfterSeconds));
    return sendError(res, 'Please wait before requesting another email [EMAIL_RATE_LIMITED]', 429);
  }

  const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
  const mailAddrRate = checkMailAddressLimit(user.email);
  if (!mailAddrRate.allowed) {
    res.setHeader('Retry-After', String(mailAddrRate.retryAfterSeconds || 3600));
    return sendError(res, 'Please wait before requesting another email [EMAIL_RATE_LIMITED]', 429);
  }

  const mailIpRate = checkMailIpLimit(ip);
  if (!mailIpRate.allowed) {
    res.setHeader('Retry-After', String(mailIpRate.retryAfterSeconds || 3600));
    return sendError(res, 'Please wait before requesting another email [EMAIL_RATE_LIMITED]', 429);
  }

  recordResendAttempt(user.id);
  recordMailSentToAddress(user.email);
  recordMailSentToIp(ip);

  const tokenResult = createEmailToken({
    userId: user.id,
    kind: 'verify',
    emailAtIssue: user.email,
    requestedIp: ip,
    publicBaseUrl: config.publicBaseUrl,
    nodeEnv: config.nodeEnv,
  });

  const template = renderVerifyEmailTemplate({
    link: tokenResult.link,
    expiresText: '24 hours',
  });

  try {
    const adapter = createMailAdapter();
    await adapter.sendMail({
      to: user.email,
      subject: template.subject,
      text: template.text,
      html: template.html,
      kind: 'verify',
    });
  } catch (err: any) {
    console.error(`[MailError] Failed to send verify email: ${err?.constructor?.name || 'MailDeliveryError'}`);
  }

  return res.status(200).json({
    data: { sent: true },
    error: null,
  });
});

/**
 * POST /api/auth/forgot-password
 * Body: { email }
 * Always returns 200 { data: { status: "check_inbox" }, error: null }
 * No login required.
 */
authRouter.post('/forgot-password', authCsrfProtection, async (req: Request, res: Response) => {
  const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
  try {
    const result = await requestPasswordReset(req.body?.email, { ip });
    return res.status(200).json({
      data: result,
      error: null,
    });
  } catch (err: any) {
    if (err instanceof PasswordResetError) {
      if (err.retryAfterSeconds) {
        res.setHeader('Retry-After', String(err.retryAfterSeconds));
      }
      return sendError(res, err.message, err.statusCode, err.code);
    }
    return sendError(res, 'Failed to process request', 500);
  }
});

/**
 * POST /api/auth/reset-password
 * Body: { token, newPassword }
 * Consumes reset token and sets new password. Revokes all sessions.
 * No login required.
 */
authRouter.post('/reset-password', authCsrfProtection, async (req: Request, res: Response) => {
  const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
  const { token, newPassword } = req.body || {};
  try {
    const result = await resetPasswordWithToken(token, newPassword, { ip });
    return res.status(200).json({
      data: result,
      error: null,
    });
  } catch (err: any) {
    if (err instanceof PasswordResetError) {
      if (err.retryAfterSeconds) {
        res.setHeader('Retry-After', String(err.retryAfterSeconds));
      }
      return sendError(res, err.message, err.statusCode, err.code);
    }
    return sendError(res, 'Failed to reset password', 500);
  }
});

/**
 * POST /api/auth/email
 * Body: { currentPassword, newEmail }
 * Changes user email, resets email_verified_at = null, sends verify email to new address.
 * Login required.
 */
authRouter.post('/email', authCsrfProtection, async (req: Request, res: Response) => {
  if (!req.user) {
    return sendError(res, 'Login required [AUTH_REQUIRED]', 401);
  }

  const { currentPassword, newEmail } = req.body || {};
  try {
    const result = await changeUserEmail(req.user.id, currentPassword, newEmail);
    return res.status(200).json({
      data: result,
      error: null,
    });
  } catch (err: any) {
    if (err instanceof EmailChangeError) {
      if (err.retryAfterSeconds) {
        res.setHeader('Retry-After', String(err.retryAfterSeconds));
      }
      return sendError(res, err.message, err.statusCode, err.code);
    }
    return sendError(res, 'Failed to change email', 500);
  }
});

export default authRouter;
