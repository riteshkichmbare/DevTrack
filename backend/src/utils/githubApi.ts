import jwt from 'jsonwebtoken';
import { z } from 'zod';

/**
 * A small client for GitHub's REST API, used by the "Connect GitHub" flow (and later by the sync job).
 *
 * Two kinds of credentials:
 *  - the APP itself signs a short JWT with its private key (GITHUB_PRIVATE_KEY), and swaps it for an
 *    installation token to read a connected account's repositories;
 *  - a USER token, from the one-time `code` GitHub sends after installation, proves which installations
 *    the person in front of the browser can access. It is used once and never stored or logged.
 *
 * Settings are read from process.env on each call (not the frozen `env` object), so tests can turn
 * them on and off.
 */

const API = 'https://api.github.com';
const PER_PAGE = 100;
const MAX_PAGES = 10;

export class GithubApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'GithubApiError';
  }
}

function setting(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

/** Everything the install flow needs. Without all of it, "Connect GitHub" reports "not configured". */
export function isGithubAppConfigured(): boolean {
  return ['GITHUB_APP_ID', 'GITHUB_APP_SLUG', 'GITHUB_PRIVATE_KEY', 'GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET'].every(
    (name) => Boolean(setting(name)),
  );
}

/** .env files usually store the PEM on one line with literal "\n". */
function privateKey(): string {
  return (setting('GITHUB_PRIVATE_KEY') ?? '').replace(/\\n/g, '\n');
}

function createAppJwt(): string {
  const now = Math.floor(Date.now() / 1000);
  // GitHub allows at most 10 minutes; iat is backdated a minute for clock drift.
  return jwt.sign({ iat: now - 60, exp: now + 9 * 60, iss: setting('GITHUB_APP_ID') }, privateKey(), {
    algorithm: 'RS256',
  });
}

async function githubFetch(path: string, token: string, init: RequestInit = {}): Promise<unknown> {
  const res = await fetch(path.startsWith('http') ? path : `${API}${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'DevTrack',
      Authorization: `Bearer ${token}`,
      ...init.headers,
    },
  });
  if (!res.ok) throw new GithubApiError(res.status, `GitHub API ${init.method ?? 'GET'} ${path} failed with ${res.status}`);
  return res.json();
}

// --- Installation tokens (cached until shortly before they expire) ---------------------------

const tokenCache = new Map<number, { token: string; expiresAt: number }>();

async function getInstallationToken(installationId: number): Promise<string> {
  const cached = tokenCache.get(installationId);
  if (cached && cached.expiresAt - Date.now() > 5 * 60 * 1000) return cached.token;

  const data = z
    .object({ token: z.string(), expires_at: z.string() })
    .parse(await githubFetch(`/app/installations/${installationId}/access_tokens`, createAppJwt(), { method: 'POST' }));
  tokenCache.set(installationId, { token: data.token, expiresAt: Date.parse(data.expires_at) });
  return data.token;
}

// --- Response shapes (only the fields DevTrack uses) -----------------------------------------

const accountSchema = z.object({ id: z.number(), login: z.string(), type: z.string().optional() });

const installationSchema = z.object({
  id: z.number(),
  account: accountSchema.nullish(),
  repository_selection: z.string().optional(),
});
export type GithubInstallationInfo = z.infer<typeof installationSchema>;

const repositorySchema = z.object({
  id: z.number(),
  name: z.string(),
  full_name: z.string(),
  private: z.boolean().optional(),
  html_url: z.string().optional(),
  default_branch: z.string().optional(),
});
export type GithubRepositoryInfo = z.infer<typeof repositorySchema>;

/** Wrapped in an object (not bare functions) so tests can replace these with spies. */
export const githubApi = {
  /** The page where someone installs the app; GitHub sends `state` back to the callback unchanged. */
  installUrl(state: string): string {
    return `https://github.com/apps/${encodeURIComponent(setting('GITHUB_APP_SLUG') ?? '')}/installations/new?state=${encodeURIComponent(state)}`;
  },

  /** Swaps the one-time `code` from the install redirect for a user access token. */
  async exchangeCode(code: string): Promise<string> {
    const res = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'DevTrack' },
      body: JSON.stringify({ client_id: setting('GITHUB_CLIENT_ID'), client_secret: setting('GITHUB_CLIENT_SECRET'), code }),
    });
    if (!res.ok) throw new GithubApiError(res.status, `GitHub code exchange failed with ${res.status}`);
    // GitHub answers 200 with { error } for a bad or used code.
    const data = z.object({ access_token: z.string().optional(), error: z.string().optional() }).parse(await res.json());
    if (!data.access_token) throw new GithubApiError(400, `GitHub code exchange failed: ${data.error ?? 'no token'}`);
    return data.access_token;
  },

  /** True if the user behind `userToken` can access the installation (GitHub's own ownership check). */
  async userCanAccessInstallation(userToken: string, installationId: number): Promise<boolean> {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const data = z
        .object({ installations: z.array(z.object({ id: z.number() })) })
        .parse(await githubFetch(`/user/installations?per_page=${PER_PAGE}&page=${page}`, userToken));
      if (data.installations.some((i) => i.id === installationId)) return true;
      if (data.installations.length < PER_PAGE) return false;
    }
    return false;
  },

  async getInstallation(installationId: number): Promise<GithubInstallationInfo> {
    return installationSchema.parse(await githubFetch(`/app/installations/${installationId}`, createAppJwt()));
  },

  async listInstallationRepositories(installationId: number): Promise<GithubRepositoryInfo[]> {
    const token = await getInstallationToken(installationId);
    const repos: GithubRepositoryInfo[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const data = z
        .object({ repositories: z.array(repositorySchema) })
        .parse(await githubFetch(`/installation/repositories?per_page=${PER_PAGE}&page=${page}`, token));
      repos.push(...data.repositories);
      if (data.repositories.length < PER_PAGE) break;
    }
    return repos;
  },
};
