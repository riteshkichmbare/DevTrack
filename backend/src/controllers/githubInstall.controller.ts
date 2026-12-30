import { randomBytes } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import type { CookieOptions } from 'express';
import { env, isProduction } from '../config/env.js';
import { GithubInstallationModel } from '../models/githubInstallation.model.js';
import { MembershipModel, hasRoleAtLeast } from '../models/membership.model.js';
import { RepositoryModel } from '../models/repository.model.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { githubApi, isGithubAppConfigured } from '../utils/githubApi.js';
import { markRepositoriesRemoved, saveRepositories } from '../utils/githubEvents.js';
import { logger } from '../utils/logger.js';

/**
 * "Connect GitHub":
 *  1. POST /organizations/:orgId/github/install -> the app's install page, with a signed `state`
 *     saying which organization and which user started.
 *  2. The user installs the app on GitHub. Because "Request user authorization (OAuth) during
 *     installation" is on, GitHub redirects the browser to GET /github/callback with `state`, the
 *     `installation_id` and a one-time `code`.
 *  3. The callback checks the state, that the same user is logged in and still an owner or admin, then
 *     asks GitHub (with the user's token from `code`) whether that user can access the installation.
 *     Only then is the installation linked to the organization. The installation_id in the address
 *     alone is never trusted: anyone could type another number there.
 */

const STATE_AUDIENCE = 'devtrack:github-install';
const STATE_TTL = '15m';

// The state also goes in a short-lived cookie: when the app is already installed, GitHub sends the
// browser through its Configure page and may come back without the state in the address.
const STATE_COOKIE = 'devtrack_github_state';
const stateCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? 'none' : 'lax', // like the login cookie: sent on the redirect back from GitHub
  path: '/api/v1/github',
};

function notConfigured() {
  return new ApiError(503, 'GitHub is not configured on this server', 'GITHUB_NOT_CONFIGURED');
}

/** POST /organizations/:orgId/github/install (owners and admins) */
export async function startGithubInstall(req: Request, res: Response) {
  if (!isGithubAppConfigured()) throw notConfigured();

  const state = jwt.sign({ org: String(req.organization!._id), nonce: randomBytes(8).toString('hex') }, env.JWT_SECRET, {
    subject: String(req.user!._id),
    audience: STATE_AUDIENCE,
    expiresIn: STATE_TTL,
    algorithm: 'HS256',
  });
  res.cookie(STATE_COOKIE, state, { ...stateCookieOptions, maxAge: 15 * 60 * 1000 });
  sendSuccess(res, { url: githubApi.installUrl(state) });
}

function readState(state: unknown): { orgId: string; userId: string } | null {
  if (typeof state !== 'string') return null;
  try {
    const payload = jwt.verify(state, env.JWT_SECRET, { audience: STATE_AUDIENCE, algorithms: ['HS256'] });
    if (typeof payload === 'string' || typeof payload.sub !== 'string' || typeof payload.org !== 'string') return null;
    if (!Types.ObjectId.isValid(payload.org)) return null;
    return { orgId: payload.org, userId: payload.sub };
  } catch {
    return null;
  }
}

/** The logged-in user's id, using the same checks as requireAuth, or null. */
function sessionUserId(req: Request, res: Response): Promise<string | null> {
  return new Promise((resolve) => {
    const next: NextFunction = (err?: unknown) => resolve(err ? null : String(req.user!._id));
    void Promise.resolve(requireAuth(req, res, next)).catch(() => resolve(null));
  });
}

class ConnectError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}

/** Links the installation to the organization unless another organization already has it. */
async function connectInstallation(installationId: number, orgId: Types.ObjectId) {
  const info = await githubApi.getInstallation(installationId);
  const repos = await githubApi.listInstallationRepositories(installationId);

  try {
    // Only an unclaimed, deleted or already-ours installation matches; anything else makes the upsert
    // try to insert a duplicate installationId, which the unique index rejects.
    await GithubInstallationModel.findOneAndUpdate(
      { installationId, $or: [{ organization: null }, { organization: orgId }, { status: 'deleted' }] },
      {
        $set: {
          organization: orgId,
          status: 'active',
          ...(info.account && { account: { id: info.account.id, login: info.account.login, type: info.account.type ?? null } }),
          ...(info.repository_selection && { repositorySelection: info.repository_selection }),
        },
      },
      { upsert: true },
    );
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new ConnectError('already_connected');
    throw err;
  }

  await RepositoryModel.updateMany({ installationId }, { $set: { organization: orgId } });
  await saveRepositories(installationId, orgId, repos);
  await markRepositoriesRemoved({ installationId, githubId: { $nin: repos.map((r) => r.id) } });
}

/** GET /github/callback (GitHub redirects the browser here after installation) */
export async function githubInstallCallback(req: Request, res: Response) {
  const { code, installation_id: installationIdParam, setup_action: setupAction } = req.query;

  const rawState: unknown = req.query.state || req.cookies?.[STATE_COOKIE];
  res.clearCookie(STATE_COOKIE, stateCookieOptions);

  // Changing the repository selection on GitHub, without starting from DevTrack, also lands here.
  // Webhooks keep the repositories in step, so there is nothing to do.
  if (setupAction === 'update' && !rawState) return res.redirect(`${env.CLIENT_URL}/app?github=updated`);

  const state = readState(rawState);
  if (!state) return res.redirect(`${env.CLIENT_URL}/app?github_error=invalid_state`);

  const back = (query: string) => res.redirect(`${env.CLIENT_URL}/app/o/${state.orgId}/settings?${query}`);

  const userId = await sessionUserId(req, res);
  if (!userId) return back('github_error=login_required');
  if (userId !== state.userId) return back('github_error=wrong_user');

  const membership = await MembershipModel.findOne({ organization: state.orgId, user: userId });
  if (!membership || !hasRoleAtLeast(membership.role, 'admin')) return back('github_error=forbidden');

  // A GitHub organization member without admin rights can only ask its admins to install the app.
  if (setupAction === 'request') return back('github=requested');

  const installationId = Number(installationIdParam);
  if (!Number.isSafeInteger(installationId) || installationId <= 0) return back('github_error=github_failed');
  if (typeof code !== 'string' || !code) return back('github_error=unverified');
  if (!isGithubAppConfigured()) return back('github_error=not_configured');

  try {
    const userToken = await githubApi.exchangeCode(code);
    if (!(await githubApi.userCanAccessInstallation(userToken, installationId))) {
      return back('github_error=forbidden_installation');
    }
    await connectInstallation(installationId, new Types.ObjectId(state.orgId));
  } catch (err) {
    if (err instanceof ConnectError) return back(`github_error=${err.code}`);
    logger.error('Connecting GitHub failed:', err instanceof Error ? err.message : err);
    return back('github_error=github_failed');
  }

  logger.info(`GitHub installation ${installationId} connected to organization ${state.orgId}`);
  back('github=connected');
}

/** GET /organizations/:orgId/github (any member) */
export async function getGithubConnection(req: Request, res: Response) {
  const organization = req.organization!._id;
  const installations = await GithubInstallationModel.find({ organization, status: { $ne: 'deleted' } }).sort({
    createdAt: 1,
  });
  const repositories = await RepositoryModel.find({
    organization,
    removedAt: null,
    installationId: { $in: installations.map((i) => i.installationId) },
  }).sort({ fullName: 1 });

  sendSuccess(res, {
    configured: isGithubAppConfigured(),
    installations: installations.map((i) => ({
      installationId: i.installationId,
      account: i.account?.login ? { id: i.account.id, login: i.account.login, type: i.account.type } : null,
      status: i.status,
      repositorySelection: i.repositorySelection,
      connectedAt: i.updatedAt,
    })),
    repositories: repositories.map((r) => ({
      id: String(r._id),
      installationId: r.installationId,
      name: r.name,
      fullName: r.fullName,
      private: r.private,
      htmlUrl: r.htmlUrl,
      defaultBranch: r.defaultBranch,
    })),
  });
}

/** DELETE /organizations/:orgId/github/installations/:installationId (owners and admins) */
export async function disconnectGithubInstallation(req: Request, res: Response) {
  const organization = req.organization!._id;
  const installationId = Number(req.params.installationId);
  if (!Number.isSafeInteger(installationId)) throw ApiError.notFound('GitHub connection not found');

  const updated = await GithubInstallationModel.findOneAndUpdate(
    { installationId, organization },
    { $set: { organization: null } },
  );
  if (!updated) throw ApiError.notFound('GitHub connection not found');

  // New events from this installation are ignored from now on. Saved commits, pull requests and
  // task links keep their organization, so tasks still show their history.
  await RepositoryModel.updateMany({ installationId, organization }, { $set: { organization: null } });
  logger.info(`GitHub installation ${installationId} disconnected from organization ${String(organization)}`);
  sendSuccess(res, { disconnected: true });
}
