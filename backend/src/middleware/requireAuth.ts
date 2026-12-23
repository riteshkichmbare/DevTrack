import type { RequestHandler } from 'express';
import { UserModel, type UserDocument } from '../models/user.model.js';
import { ApiError } from '../utils/ApiError.js';
import { AUTH_COOKIE_NAME } from '../utils/authCookie.js';
import { verifyToken } from '../utils/jwt.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by requireAuth on protected routes. */
      user?: UserDocument;
    }
  }
}

/** Rejects the request with 401 unless it carries a valid auth cookie for an existing user. */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token: unknown = req.cookies?.[AUTH_COOKIE_NAME];
  const payload = typeof token === 'string' ? verifyToken(token) : null;
  if (!payload) return next(ApiError.unauthorized());

  const user = await UserModel.findById(payload.sub).select('+passwordChangedAt');
  if (!user) return next(ApiError.unauthorized());

  // A token issued before the last password reset belongs to an old session: reject it.
  if (user.passwordChangedAt && payload.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
    return next(ApiError.unauthorized('Your session has expired, please log in again'));
  }

  req.user = user;
  next();
};
