import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { cacheService } from './cache.ts';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
const SESSION_TTL_SECONDS = 60 * 60 * 8; // 8 hours

function getJwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_FALLBACK_SECRET;
}

export interface SessionTokenPayload {
  sub: string;
  email: string;
  displayName?: string | null;
  role: string;
  jti: string;
  iat?: number;
  exp?: number;
}

export interface IssuedSession {
  token: string;
  sessionId: string;
  expiresAt: string;
  expiresInSeconds: number;
}

export function issueJwtSession(user: {
  uid: string;
  email: string;
  displayName?: string | null;
  role?: string;
}): IssuedSession {
  const sessionId = crypto.randomUUID();
  const payload: Omit<SessionTokenPayload, 'iat' | 'exp'> = {
    sub: user.uid,
    email: user.email,
    displayName: user.displayName ?? null,
    role: user.role ?? 'admin',
    jti: sessionId,
  };

  const token = jwt.sign(payload, getJwtSecret(), {
    algorithm: 'HS256',
    expiresIn: SESSION_TTL_SECONDS,
    issuer: 'cakeping-api',
  });

  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();
  return {
    token,
    sessionId,
    expiresAt,
    expiresInSeconds: SESSION_TTL_SECONDS,
  };
}

export async function verifyJwtSession(token: string): Promise<SessionTokenPayload> {
  const decoded = jwt.verify(token, getJwtSecret(), {
    algorithms: ['HS256'],
    issuer: 'cakeping-api',
  }) as SessionTokenPayload;

  if (!decoded.sub || !decoded.jti) {
    throw new Error('Malformed session token payload');
  }

  const revoked = await cacheService.get<boolean>(`jwt:revoked:${decoded.jti}`);
  if (revoked) {
    throw new Error('Session token has been revoked');
  }

  return decoded;
}

export async function revokeJwtSession(jti: string, remainingSeconds?: number): Promise<void> {
  const ttl = Math.max(60, remainingSeconds ?? SESSION_TTL_SECONDS);
  await cacheService.set(`jwt:revoked:${jti}`, true, ttl);
}
