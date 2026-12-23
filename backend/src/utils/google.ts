import { OAuth2Client } from 'google-auth-library';
import { env } from '../config/env.js';

export interface GoogleProfile {
  googleId: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  avatarUrl?: string;
}

export function isGoogleConfigured(): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

function createClient() {
  return new OAuth2Client({
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    redirectUri: env.GOOGLE_CALLBACK_URL,
  });
}

/** Wrapped in an object (not bare functions) so tests can replace these with spies. */
export const google = {
  /** The Google consent-screen URL the browser is redirected to. */
  getAuthUrl(state: string): string {
    return createClient().generateAuthUrl({
      scope: ['openid', 'email', 'profile'],
      state,
      prompt: 'select_account', // always let the user pick which Google account
    });
  },

  /** Exchanges the one-time code from Google's redirect for the user's verified profile. */
  async getProfile(code: string): Promise<GoogleProfile> {
    const client = createClient();
    const { tokens } = await client.getToken(code);
    if (!tokens.id_token) throw new Error('Google did not return an ID token');

    // Checks Google's signature, the expiry, and that the token was issued for OUR client id.
    const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: env.GOOGLE_CLIENT_ID });
    const payload = ticket.getPayload();
    if (!payload?.sub || !payload.email) throw new Error('Google profile is missing id or email');

    return {
      googleId: payload.sub,
      email: payload.email.toLowerCase(),
      emailVerified: payload.email_verified === true,
      name: payload.name,
      avatarUrl: payload.picture,
    };
  },
};
