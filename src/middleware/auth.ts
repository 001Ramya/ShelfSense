import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySessionToken } from '../lib/auth-utils.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export interface AuthUser {
  uid: string;
  email: string;
  name: string;
  authProvider: 'firebase' | 'password';
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  // 1. Check custom signed session token if prefixed
  if (token.startsWith('ss.')) {
    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
      return;
    }
    try {
      const existing = await db
        .select()
        .from(users)
        .where(eq(users.uid, payload.uid))
        .limit(1);
      if (existing.length === 0) {
        res.status(401).json({ error: 'Unauthorized: User not found' });
        return;
      }
      req.user = {
        uid: existing[0].uid,
        email: existing[0].email,
        name: existing[0].name,
        authProvider: 'password',
      };
      next();
      return;
    } catch (error) {
      console.error('Auth user lookup failed:', error);
      res.status(500).json({ error: 'Authentication verification failed' });
      return;
    }
  }

  // 2. Verify Firebase ID Token
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = {
      uid: decoded.uid,
      email: decoded.email ?? '',
      name:
        (typeof decoded.name === 'string' && decoded.name) ||
        (decoded.email ? decoded.email.split('@')[0] : 'Manager'),
      authProvider: 'firebase',
    };
    next();
    return;
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
    return;
  }
};
