import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { CommitModel } from '../src/models/commit.model.js';
import { GithubInstallationModel } from '../src/models/githubInstallation.model.js';
import { MembershipModel } from '../src/models/membership.model.js';
import { RepositoryModel } from '../src/models/repository.model.js';
import { githubApi } from '../src/utils/githubApi.js';
import { useTestDatabase } from './helpers/db.js';
import { addMember, createOrg, signUp } from './helpers/users.js';

useTestDatabase('github_install');
const app = createApp();

const GITHUB_SETTINGS = {
  GITHUB_APP_ID: '123',
  GITHUB_APP_SLUG: 'devtrack-test',
  GITHUB_PRIVATE_KEY: 'test-key',
  GITHUB_CLIENT_ID: 'client-id',
  GITHUB_CLIENT_SECRET: 'client-secret',
};

const INSTALLATION_ID = 4242;
const repos = [
  { id: 1, name: 'website', full_name: 'acme/website', private: true, html_url: 'https://github.com/acme/website', default_branch: 'main' },
  { id: 2, name: 'mobile', full_name: 'acme/mobile', private: false, html_url: 'https://github.com/acme/mobile', default_branch: 'main' },
];

let canAccess: boolean;

beforeEach(() => {
  Object.assign(process.env, GITHUB_SETTINGS);
  canAccess = true;
  vi.spyOn(githubApi, 'exchangeCode').mockResolvedValue('user-token');
  vi.spyOn(githubApi, 'userCanAccessInstallation').mockImplementation(async () => canAccess);
  vi.spyOn(githubApi, 'getInstallation').mockResolvedValue({
    id: INSTALLATION_ID,
    account: { id: 77, login: 'acme', type: 'Organization' },
    repository_selection: 'selected',
  });
  vi.spyOn(githubApi, 'listInstallationRepositories').mockResolvedValue(repos);
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const name of Object.keys(GITHUB_SETTINGS)) delete process.env[name];
});

type Agent = Awaited<ReturnType<typeof signUp>>['agent'];

async function setup() {
  const owner = await signUp(app, 'Owner');
  const org = await createOrg(owner.agent, 'Acme');
  return { owner, org };
}

/** Starts the flow and returns the state GitHub would send back. */
async function startInstall(agent: Agent, orgId: string) {
  const res = await agent.post(`/api/v1/organizations/${orgId}/github/install`);
  expect(res.status).toBe(200);
  const url = new URL(res.body.data.url);
  return url.searchParams.get('state')!;
}

function callback(agent: Agent, query: Record<string, string>) {
  return agent.get('/api/v1/github/callback').query(query);
}

function settingsUrl(orgId: string, query: string) {
  return `${env.CLIENT_URL}/app/o/${orgId}/settings?${query}`;
}

describe('POST /organizations/:orgId/github/install', () => {
  it('returns the app install page with a signed state', async () => {
    const { owner, org } = await setup();
    const res = await owner.agent.post(`/api/v1/organizations/${org.id}/github/install`);
    expect(res.status).toBe(200);
    const url = new URL(res.body.data.url);
    expect(url.origin + url.pathname).toBe('https://github.com/apps/devtrack-test/installations/new');
    expect(url.searchParams.get('state')).toBeTruthy();
  });

  it('is only for owners and admins', async () => {
    const { owner, org } = await setup();
    const dev = await signUp(app, 'Dev');
    await addMember(org.id, dev.id, 'developer');
    const res = await dev.agent.post(`/api/v1/organizations/${org.id}/github/install`);
    expect(res.status).toBe(403);
    void owner;
  });

  it('answers 503 when the GitHub App is not configured', async () => {
    const { owner, org } = await setup();
    delete process.env.GITHUB_CLIENT_SECRET;
    const res = await owner.agent.post(`/api/v1/organizations/${org.id}/github/install`);
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('GITHUB_NOT_CONFIGURED');
  });
});

describe('GET /github/callback', () => {
  it('connects the installation and saves its repositories', async () => {
    const { owner, org } = await setup();
    const state = await startInstall(owner.agent, org.id);

    const res = await callback(owner.agent, { code: 'abc', installation_id: String(INSTALLATION_ID), setup_action: 'install', state });

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(settingsUrl(org.id, 'github=connected'));
    expect(githubApi.userCanAccessInstallation).toHaveBeenCalledWith('user-token', INSTALLATION_ID);
    const installation = await GithubInstallationModel.findOne({ installationId: INSTALLATION_ID });
    expect(String(installation!.organization)).toBe(org.id);
    expect(installation!.account?.login).toBe('acme');
    expect(installation!.status).toBe('active');
    const saved = await RepositoryModel.find({ organization: org.id }).sort({ fullName: 1 });
    expect(saved.map((r) => r.fullName)).toEqual(['acme/mobile', 'acme/website']);
  });

  it('refuses an installation the user cannot access (edited installation_id)', async () => {
    const { owner, org } = await setup();
    const state = await startInstall(owner.agent, org.id);
    canAccess = false;

    const res = await callback(owner.agent, { code: 'abc', installation_id: '999', setup_action: 'install', state });

    expect(res.headers.location).toBe(settingsUrl(org.id, 'github_error=forbidden_installation'));
    expect(await GithubInstallationModel.countDocuments()).toBe(0);
    expect(await RepositoryModel.countDocuments()).toBe(0);
  });

  it('refuses an installation already connected to another organization', async () => {
    const { owner, org } = await setup();
    const other = await createOrg(owner.agent, 'Globex');
    await GithubInstallationModel.create({ installationId: INSTALLATION_ID, organization: other.id });
    const state = await startInstall(owner.agent, org.id);

    const res = await callback(owner.agent, { code: 'abc', installation_id: String(INSTALLATION_ID), setup_action: 'install', state });

    expect(res.headers.location).toBe(settingsUrl(org.id, 'github_error=already_connected'));
    const installation = await GithubInstallationModel.findOne({ installationId: INSTALLATION_ID });
    expect(String(installation!.organization)).toBe(other.id);
  });

  it('takes over an installation that was uninstalled before', async () => {
    const { owner, org } = await setup();
    const other = await createOrg(owner.agent, 'Globex');
    await GithubInstallationModel.create({ installationId: INSTALLATION_ID, organization: other.id, status: 'deleted' });
    const state = await startInstall(owner.agent, org.id);

    const res = await callback(owner.agent, { code: 'abc', installation_id: String(INSTALLATION_ID), setup_action: 'install', state });

    expect(res.headers.location).toBe(settingsUrl(org.id, 'github=connected'));
  });

  it('refuses when a different user finishes the flow', async () => {
    const { owner, org } = await setup();
    const state = await startInstall(owner.agent, org.id);
    const stranger = await signUp(app, 'Stranger');

    const res = await callback(stranger.agent, { code: 'abc', installation_id: String(INSTALLATION_ID), setup_action: 'install', state });

    expect(res.headers.location).toBe(settingsUrl(org.id, 'github_error=wrong_user'));
    expect(await GithubInstallationModel.countDocuments()).toBe(0);
  });

  it('refuses when the user is no longer an admin', async () => {
    const { owner, org } = await setup();
    const admin = await signUp(app, 'Admin');
    await addMember(org.id, admin.id, 'admin');
    const state = await startInstall(admin.agent, org.id);
    await MembershipModel.updateOne({ organization: org.id, user: admin.id }, { role: 'developer' });

    const res = await callback(admin.agent, { code: 'abc', installation_id: String(INSTALLATION_ID), setup_action: 'install', state });

    expect(res.headers.location).toBe(settingsUrl(org.id, 'github_error=forbidden'));
    expect(await GithubInstallationModel.countDocuments()).toBe(0);
    void owner;
  });

  it('rejects a tampered or expired state', async () => {
    const { owner, org } = await setup();
    const forged = jwt.sign({ org: org.id }, 'not-the-secret', { subject: owner.id });
    const expired = jwt.sign({ org: org.id }, env.JWT_SECRET, {
      subject: owner.id,
      audience: 'devtrack:github-install',
      expiresIn: -10,
    });

    for (const state of [forged, expired, 'garbage']) {
      const res = await callback(owner.agent, { code: 'abc', installation_id: String(INSTALLATION_ID), setup_action: 'install', state });
      expect(res.headers.location).toBe(`${env.CLIENT_URL}/app?github_error=invalid_state`);
    }
    expect(await GithubInstallationModel.countDocuments()).toBe(0);
  });

  it('refuses when GitHub did not ask the user to authorize (no code)', async () => {
    const { owner, org } = await setup();
    const state = await startInstall(owner.agent, org.id);

    const res = await callback(owner.agent, { installation_id: String(INSTALLATION_ID), setup_action: 'install', state });

    expect(res.headers.location).toBe(settingsUrl(org.id, 'github_error=unverified'));
    expect(await GithubInstallationModel.countDocuments()).toBe(0);
  });

  it('reports a GitHub failure without saving anything', async () => {
    const { owner, org } = await setup();
    const state = await startInstall(owner.agent, org.id);
    vi.mocked(githubApi.exchangeCode).mockRejectedValue(new Error('bad code'));

    const res = await callback(owner.agent, { code: 'abc', installation_id: String(INSTALLATION_ID), setup_action: 'install', state });

    expect(res.headers.location).toBe(settingsUrl(org.id, 'github_error=github_failed'));
    expect(await GithubInstallationModel.countDocuments()).toBe(0);
  });

  it('connects when the app was already installed and GitHub comes back without the state', async () => {
    const { owner, org } = await setup();
    await startInstall(owner.agent, org.id); // also leaves the state in a short-lived cookie

    const res = await callback(owner.agent, { code: 'abc', installation_id: String(INSTALLATION_ID), setup_action: 'update' });

    expect(res.headers.location).toBe(settingsUrl(org.id, 'github=connected'));
    const installation = await GithubInstallationModel.findOne({ installationId: INSTALLATION_ID });
    expect(String(installation!.organization)).toBe(org.id);
  });

  it('does nothing for a repository change made on GitHub without starting from DevTrack', async () => {
    const { owner } = await setup();
    const res = await callback(owner.agent, { code: 'abc', installation_id: String(INSTALLATION_ID), setup_action: 'update' });
    expect(res.headers.location).toBe(`${env.CLIENT_URL}/app?github=updated`);
    expect(await GithubInstallationModel.countDocuments()).toBe(0);
  });

  it('says "requested" when a GitHub organization admin must approve first', async () => {
    const { owner, org } = await setup();
    const state = await startInstall(owner.agent, org.id);

    const res = await callback(owner.agent, { code: 'abc', setup_action: 'request', state });

    expect(res.headers.location).toBe(settingsUrl(org.id, 'github=requested'));
  });
});

describe('GET /organizations/:orgId/github and disconnect', () => {
  async function connected() {
    const ctx = await setup();
    const state = await startInstall(ctx.owner.agent, ctx.org.id);
    await callback(ctx.owner.agent, { code: 'abc', installation_id: String(INSTALLATION_ID), setup_action: 'install', state });
    return ctx;
  }

  it('lists the connection and repositories to any member', async () => {
    const { org } = await connected();
    const dev = await signUp(app, 'Dev');
    await addMember(org.id, dev.id, 'developer');

    const res = await dev.agent.get(`/api/v1/organizations/${org.id}/github`);

    expect(res.status).toBe(200);
    expect(res.body.data.configured).toBe(true);
    expect(res.body.data.installations).toEqual([
      expect.objectContaining({ installationId: INSTALLATION_ID, account: { id: 77, login: 'acme', type: 'Organization' } }),
    ]);
    expect(res.body.data.repositories.map((r: { fullName: string }) => r.fullName)).toEqual(['acme/mobile', 'acme/website']);
  });

  it('shows nothing from another organization, and 404 to outsiders', async () => {
    await connected();
    const other = await signUp(app, 'Other');
    const otherOrg = await createOrg(other.agent, 'Globex');

    const mine = await other.agent.get(`/api/v1/organizations/${otherOrg.id}/github`);
    expect(mine.body.data.installations).toEqual([]);
    expect(mine.body.data.repositories).toEqual([]);

    const ownerOrg = await GithubInstallationModel.findOne({ installationId: INSTALLATION_ID });
    const outsider = await other.agent.get(`/api/v1/organizations/${String(ownerOrg!.organization)}/github`);
    expect(outsider.status).toBe(404);
  });

  it('disconnects but keeps saved history', async () => {
    const { owner, org } = await connected();
    const repo = await RepositoryModel.findOne({ githubId: 1 });
    await CommitModel.create({
      organization: org.id,
      repository: repo!._id,
      sha: 'a'.repeat(40),
      message: 'WEB-1 something',
      url: 'https://github.com/acme/website/commit/aaa',
      committedAt: new Date(),
    });

    const res = await owner.agent.delete(`/api/v1/organizations/${org.id}/github/installations/${INSTALLATION_ID}`);

    expect(res.status).toBe(200);
    const installation = await GithubInstallationModel.findOne({ installationId: INSTALLATION_ID });
    expect(installation!.organization).toBeNull();
    expect(await RepositoryModel.countDocuments({ organization: org.id })).toBe(0);
    expect(await CommitModel.countDocuments({ organization: org.id })).toBe(1);

    const status = await owner.agent.get(`/api/v1/organizations/${org.id}/github`);
    expect(status.body.data.installations).toEqual([]);
  });

  it('only lets owners and admins disconnect, and 404s an unknown installation', async () => {
    const { owner, org } = await connected();
    const dev = await signUp(app, 'Dev');
    await addMember(org.id, dev.id, 'developer');

    expect((await dev.agent.delete(`/api/v1/organizations/${org.id}/github/installations/${INSTALLATION_ID}`)).status).toBe(403);
    expect((await owner.agent.delete(`/api/v1/organizations/${org.id}/github/installations/1`)).status).toBe(404);
  });
});
