import type { Request, Response, NextFunction } from 'express';
import { parseCookies } from './auth.js';
import { validateSession } from '../services/auth/authService.js';
import type { AuthUser } from '../types.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser | null;
      sessionTokenHash?: string | null;
    }
  }
}

/**
 * Soft authentication middleware.
 * Inspects the 'ripple_user_session' cookie and attaches user info to req.user if valid.
 * Does NOT enforce authentication or block any request.
 */
export async function attachUser(req: Request, _res: Response, next: NextFunction): Promise<void> {
  req.user = null;
  req.sessionTokenHash = null;

  try {
    const cookies = parseCookies(req.headers.cookie);
    const userSessionToken = cookies['ripple_user_session'];

    if (userSessionToken) {
      const auth = await validateSession(userSessionToken);
      if (auth) {
        req.user = auth.user;
        req.sessionTokenHash = auth.session.token_hash;
      }
    }
  } catch {
    // Soft middleware must never crash or block requests
  }

  next();
}
