import type { Request, Response, NextFunction } from 'express';
import config from '../config.js';
import { sendError } from '../utils/response.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const API_CSP =
  "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

const APP_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'";

/**
 * Sets standard HTTP security headers across API and static app responses.
 */
export function securityHeadersMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    req.path.startsWith('/api') ? API_CSP : APP_CSP
  );

  if (
    config.nodeEnv === 'production' &&
    (req.secure || req.headers['x-forwarded-proto'] === 'https')
  ) {
    res.setHeader(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains'
    );
  }

  next();
}

/**
 * Validates that an Origin (or Referer origin) header matches either the active Host
 * (honouring X-Forwarded-Host only when TRUST_PROXY=true) or an explicit CORS_ORIGIN.
 * Wildcard CORS_ORIGIN="*" is never accepted for credentialed / CSRF origin checks.
 */
export function isOriginAllowed(originOrReferer: string, req: Request): boolean {
  try {
    const parsedUrl = new URL(originOrReferer);
    const parsedHost = parsedUrl.host.toLowerCase();

    const rawHost =
      config.trustProxy && req.headers['x-forwarded-host']
        ? req.headers['x-forwarded-host']
        : req.headers.host;
    const hostStr = (
      typeof rawHost === 'string'
        ? rawHost.split(',')[0].trim()
        : (rawHost?.[0] || '').trim()
    ).toLowerCase();

    if (hostStr && parsedHost === hostStr) {
      return true;
    }

    const configuredCors = config.corsOrigin?.trim() || '';
    if (configuredCors && configuredCors !== '*') {
      try {
        const corsUrl = new URL(configuredCors);
        if (corsUrl.origin.toLowerCase() === parsedUrl.origin.toLowerCase()) {
          return true;
        }
      } catch {
        if (configuredCors.toLowerCase() === parsedUrl.origin.toLowerCase()) {
          return true;
        }
      }
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Global CSRF origin protection for state-changing /api routes (POST/PUT/PATCH/DELETE).
 * Checks Origin header (or Referer if Origin is omitted); non-browser requests without both
 * headers proceed as before.
 */
export function csrfOriginProtection(
  req: Request,
  res: Response,
  next: NextFunction
): void | Response {
  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    return next();
  }

  const originHeader = req.headers.origin;
  if (originHeader !== undefined) {
    if (!originHeader || !isOriginAllowed(originHeader, req)) {
      return sendError(res, 'Origin not allowed [CSRF_BLOCKED]', 403);
    }
    return next();
  }

  const refererHeader = req.headers.referer;
  if (refererHeader) {
    if (!isOriginAllowed(refererHeader, req)) {
      return sendError(res, 'Origin not allowed [CSRF_BLOCKED]', 403);
    }
  }

  return next();
}
