import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { HttpError } from '../httpError';
import type { AuthUser } from '../types';

export interface TokenVerifier {
  verifyIdToken(token: string): Promise<DecodedIdToken>;
}

const BEARER = /^Bearer ([A-Za-z0-9._-]+)$/;

/**
 * Verifies `Authorization: Bearer <Firebase ID token>` and sets req.user.
 * Missing, malformed or rejected tokens get 401; the token is never logged.
 */
export function createVerifyFirebaseToken(resolveVerifier: () => Promise<TokenVerifier | null>): RequestHandler {
  return async function verifyFirebaseToken(req: Request, res: Response, next: NextFunction) {
    const verifier = await resolveVerifier();
    if (!verifier) {
      res.status(503).json({ error: 'Authentication is not configured' });
      return;
    }
    const match = BEARER.exec(req.get('authorization') ?? '');
    if (!match?.[1]) {
      res.status(401).json({ error: 'Missing bearer token' });
      return;
    }
    let decoded: DecodedIdToken;
    try {
      decoded = await verifier.verifyIdToken(match[1]);
    } catch {
      res.status(401).json({ error: 'Invalid or expired token' });
      return;
    }
    const rawName = typeof decoded['name'] === 'string' ? decoded['name'] : (decoded.email?.split('@')[0] ?? 'Fan');
    req.user = {
      uid: decoded.uid,
      name: rawName.trim().slice(0, 60) || 'Fan',
      matchOfficial: decoded['matchOfficial'] === true,
    };
    next();
  };
}

/** The verified user, or a 401 if a route forgot the middleware. */
export function requireUser(req: Request): AuthUser {
  if (!req.user) throw new HttpError(401, 'Not signed in');
  return req.user;
}
