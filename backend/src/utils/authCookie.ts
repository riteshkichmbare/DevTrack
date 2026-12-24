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

// --- Google sign-in "state" cookie ---------------------------------------------------------
// A random value we send to Google and expect back unchanged in the callback. It proves the
// callback belongs to a sign-in that THIS browser started (protects against login CSRF).
export const OAUTH_STATE_COOKIE_NAME = 'devtrack_oauth_state';

const oauthStateOptions: CookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: 'lax', // sent on the top-level redirect back from Google
  path: '/api/v1/auth/google',
};

export function setOAuthStateCookie(res: Response, state: string) {
  res.cookie(OAUTH_STATE_COOKIE_NAME, state, { ...oauthStateOptions, maxAge: 10 * 60 * 1000 });
}

export function clearOAuthStateCookie(res: Response) {
  res.clearCookie(OAUTH_STATE_COOKIE_NAME, oauthStateOptions);
}
