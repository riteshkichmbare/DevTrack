import type { RequestHandler } from 'express';
import type { UserDocument } from '../models/user.model.js';
import { ApiError } from '../utils/ApiError.js';
import { AUTH_COOKIE_NAME } from '../utils/authCookie.js';
import { sessionFromToken } from '../utils/session.js';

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
  const session = await sessionFromToken(req.cookies?.[AUTH_COOKIE_NAME]);
  if (!session.user) {
    return next(
      session.reason === 'expired' ? ApiError.unauthorized('Your session has expired, please log in again') : ApiError.unauthorized(),
    );
  }
  req.user = session.user;
  next();
};
