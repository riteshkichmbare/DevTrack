import type { CookieOptions, Response } from 'express';
import { isProduction } from '../config/env.js';

export const AUTH_COOKIE_NAME = 'devtrack_token';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

const baseOptions: CookieOptions = {
  httpOnly: true, // JavaScript in the browser cannot read it
  secure: isProduction, // HTTPS only in production
  // Frontend and backend live on different domains in production, so cross-site cookies need 'none'.
  sameSite: isProduction ? 'none' : 'lax',
  path: '/',
};

export function setAuthCookie(res: Response, token: string) {
  res.cookie(AUTH_COOKIE_NAME, token, { ...baseOptions, maxAge: SEVEN_DAYS_MS });
}

export function clearAuthCookie(res: Response) {
  res.clearCookie(AUTH_COOKIE_NAME, baseOptions);
}
