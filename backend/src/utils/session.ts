import { UserModel, type UserDocument } from '../models/user.model.js';
import { verifyToken } from './jwt.js';

export type SessionResult = { user: UserDocument } | { user: null; reason: 'invalid' | 'expired' };

/**
 * The user an auth cookie belongs to, with the same checks for every entry point (REST and
 * sockets): a valid token, a user that still exists, and a token newer than the last password change.
 */
export async function sessionFromToken(token: unknown): Promise<SessionResult> {
  const payload = typeof token === 'string' ? verifyToken(token) : null;
  if (!payload) return { user: null, reason: 'invalid' };

  const user = await UserModel.findById(payload.sub).select('+passwordChangedAt');
  if (!user) return { user: null, reason: 'invalid' };

  // A token issued before the last password reset belongs to an old session.
  if (user.passwordChangedAt && payload.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
    return { user: null, reason: 'expired' };
  }
  return { user };
}

export async function userFromToken(token: unknown): Promise<UserDocument | null> {
  return (await sessionFromToken(token)).user;
}
