import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env.js';

export interface AuthTokenPayload {
  sub: string; // user id
  iat: number; // issued at, in seconds
}

export function signToken(userId: string): string {
  return jwt.sign({}, env.JWT_SECRET, {
    subject: userId,
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
    algorithm: 'HS256',
  });
}

/** Returns the payload, or null if the token is missing, tampered with or expired. */
export function verifyToken(token: string): AuthTokenPayload | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof payload === 'string' || typeof payload.sub !== 'string' || typeof payload.iat !== 'number') {
      return null;
    }
    return { sub: payload.sub, iat: payload.iat };
  } catch {
    return null;
  }
}
