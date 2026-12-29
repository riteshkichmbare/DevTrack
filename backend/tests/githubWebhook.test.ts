import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { CommitModel } from '../src/models/commit.model.js';
import { GithubInstallationModel } from '../src/models/githubInstallation.model.js';
import { PullRequestModel } from '../src/models/pullRequest.model.js';
import { RepositoryModel } from '../src/models/repository.model.js';
import { TaskLinkModel } from '../src/models/taskLink.model.js';
import { WebhookReceiptModel } from '../src/models/webhookReceipt.model.js';
import { signGithubPayload } from '../src/utils/githubSignature.js';
import { extractTaskKeys } from '../src/utils/taskKeys.js';
import { useTestDatabase } from './helpers/db.js';
import { createOrg, signUp } from './helpers/users.js';

useTestDatabase('github_webhook');
const app = createApp();
const SECRET = 'test-webhook-secret';
const URL = '/api/v1/webhooks/github';

let deliveryCounter = 0;
/** Sends a webhook exactly like GitHub: raw JSON body, signature and event headers. */
function deliver(event: string, payload: object, opts: { deliveryId?: string; secret?: string; signature?: string | null } = {}) {
  const body = JSON.stringify(payload);
  const req = request(app)
    .post(URL)
    .set('Content-Type', 'application/json')
    .set('X-GitHub-Event', event)
    .set('X-GitHub-Delivery', opts.deliveryId ?? `delivery-${++deliveryCounter}`);
  if (opts.signature !== null) req.set('X-Hub-Signature-256', opts.signature ?? signGithubPayload(body, opts.secret ?? SECRET));
  return req.send(body);
}

const INSTALLATION_ID = 111;
const repo = { id: 9001, name: 'website', full_name: 'acme/website', private: true, html_url: 'https://github.com/acme/website' };

function pushPayload(commits: { id: string; message: string }[], installationId = INSTALLATION_ID) {
  return {
    ref: 'refs/heads/main',
    installation: { id: installationId },
    repository: repo,
    commits: commits.map((c) => ({
      ...c,
      timestamp: '2026-12-29T10:00:00Z',
      url: `https://github.com/acme/website/commit/${c.id}`,
      author: { name: 'Arjun Singh', email: 'arjun@example.com', username: 'arjun' },
    })),
  };
}

function prPayload(action: string, overrides: Record<string, unknown> = {}) {
  return {
    action,
    installation: { id: INSTALLATION_ID },
    repository: repo,
    pull_request: {
      id: 5001,
      number: 7,
      title: 'Navbar fixes',
      body: 'Also touches WEB-2.',
      html_url: 'https://github.com/acme/website/pull/7',
      state: 'open',
      draft: false,
      merged: false,
      merged_at: null,
      closed_at: null,
      created_at: '2026-12-29T09:00:00Z',
      updated_at: '2026-12-29T09:00:00Z',
      user: { login: 'arjun' },
      head: { ref: 'web-1-navbar' },
      base: { ref: 'main' },
      ...overrides,
    },
  };
}

/** An owner with org "Acme" and project WEB holding tasks WEB-1..WEB-3, connected to the installation. */
async function setup() {
  const owner = await signUp(app, 'Owner');
  const org = await createOrg(owner.agent, 'Acme');
  const project = (await owner.agent.post(`/api/v1/organizations/${org.id}/projects`).send({ name: 'Website', key: 'WEB' })).body.data.project;
  const tasks = [];
  for (const title of ['Navbar', 'Pricing', 'Footer']) {
    tasks.push((await owner.agent.post(`/api/v1/organizations/${org.id}/projects/${project.id}/tasks`).send({ title })).body.data.task);
  }
  await GithubInstallationModel.create({ installationId: INSTALLATION_ID, organization: org.id, account: { login: 'acme' } });
  return { owner, org, project, tasks };
}

describe('task keys in text', () => {
  it('finds keys in any case, once each, and skips parts of longer words', () => {
    const keys = extractTaskKeys('Fix WEB-1 and web-2 (again WEB-1)', 'feature/mob-12-login', 'sha256-abc longword-3 WEB-4b WEB-0');
    expect(keys.map((k) => k.key)).toEqual(['WEB-1', 'WEB-2', 'MOB-12']);
  });
});

describe('POST /webhooks/github: security', () => {
  it('rejects a wrong or missing signature and stores nothing', async () => {
    const wrong = await deliver('ping', { zen: 'hi' }, { secret: 'not-the-secret' });
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.code).toBe('INVALID_SIGNATURE');

    const missing = await deliver('ping', { zen: 'hi' }, { signature: null });
    expect(missing.status).toBe(401);
    expect(await WebhookReceiptModel.countDocuments()).toBe(0);
  });

  it('rejects a body changed after signing', async () => {
    const body = JSON.stringify({ zen: 'hi' });
    const res = await request(app)
      .post(URL)
      .set('Content-Type', 'application/json')
      .set('X-GitHub-Event', 'ping')
      .set('X-GitHub-Delivery', 'tampered')
      .set('X-Hub-Signature-256', signGithubPayload(body, SECRET))
      .send(JSON.stringify({ zen: 'bye' }));
    expect(res.status).toBe(401);
  });

  it('answers 503 when the server has no webhook secret', async () => {
    const saved = env.GITHUB_WEBHOOK_SECRET;
    env.GITHUB_WEBHOOK_SECRET = undefined;
    try {
      const res = await deliver('ping', { zen: 'hi' });
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('WEBHOOK_NOT_CONFIGURED');
    } finally {
      env.GITHUB_WEBHOOK_SECRET = saved;
    }
  });

  it('needs the delivery and event headers', async () => {
    const body = JSON.stringify({});
    const res = await request(app)
      .post(URL)
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', signGithubPayload(body, SECRET))
      .send(body);
    expect(res.status).toBe(400);
  });
});

describe('POST /webhooks/github: deliveries', () => {
  it('answers a ping and records the delivery', async () => {
    const res = await deliver('ping', { zen: 'Keep it simple.' }, { deliveryId: 'abc-1' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'processed' });
    expect(await WebhookReceiptModel.findOne({ deliveryId: 'abc-1' })).toMatchObject({ event: 'ping', status: 'processed' });
  });

  it('processes a redelivered delivery only once', async () => {
    const { tasks } = await setup();
    const payload = pushPayload([{ id: 'c1', message: `Fix ${tasks[0].key}` }]);
    expect((await deliver('push', payload, { deliveryId: 'same' })).body.data.status).toBe('processed');
    const again = await deliver('push', payload, { deliveryId: 'same' });
    expect(again.status).toBe(200);
    expect(again.body.data.status).toBe('duplicate');
    expect(await WebhookReceiptModel.countDocuments({ deliveryId: 'same' })).toBe(1);
  });

  it('marks a malformed payload failed, and lets a redelivery retry it', async () => {
    await setup();
    const bad = await deliver('push', { ref: 'refs/heads/main', commits: 'oops' }, { deliveryId: 'retry-me' });
    expect(bad.status).toBe(400);
    expect(await WebhookReceiptModel.findOne({ deliveryId: 'retry-me' })).toMatchObject({ status: 'failed' });

    const good = await deliver('push', pushPayload([{ id: 'c9', message: 'WEB-1' }]), { deliveryId: 'retry-me' });
    expect(good.status).toBe(200);
    expect(good.body.data.status).toBe('processed');
    expect(await WebhookReceiptModel.findOne({ deliveryId: 'retry-me' })).toMatchObject({ status: 'processed' });
  });

  it('ignores events DevTrack does not use', async () => {
    const res = await deliver('star', { action: 'created' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('ignored');
  });
});

describe('installations', () => {
  it('stores a new installation and its repositories, not yet connected', async () => {
    const res = await deliver('installation', {
      action: 'created',
      installation: { id: 222, account: { id: 1, login: 'ritesh', type: 'User' }, repository_selection: 'selected' },
      repositories: [{ id: 1, name: 'a', full_name: 'ritesh/a', private: false }, { id: 2, name: 'b', full_name: 'ritesh/b', private: true }],
    });
    expect(res.body.data.status).toBe('processed');
    const installation = await GithubInstallationModel.findOne({ installationId: 222 });
    expect(installation).toMatchObject({ status: 'active', organization: null, account: { login: 'ritesh', type: 'User' } });
    expect(await RepositoryModel.countDocuments({ installationId: 222 })).toBe(2);

    // Activity from it is ignored until it is connected to an organization.
    const push = await deliver('push', pushPayload([{ id: 'x1', message: 'WEB-1' }], 222));
    expect(push.body.data).toMatchObject({ status: 'ignored' });
    expect(await CommitModel.countDocuments()).toBe(0);
  });

  it('tracks repositories added and removed, and a deleted installation', async () => {
    await setup();
    await deliver('installation_repositories', {
      action: 'added',
      installation: { id: INSTALLATION_ID, account: { id: 3, login: 'acme', type: 'Organization' } },
      repositories_added: [{ id: 77, name: 'api', full_name: 'acme/api' }],
      repositories_removed: [],
    });
    expect(await RepositoryModel.findOne({ githubId: 77 })).toMatchObject({ fullName: 'acme/api', removedAt: null });

    await deliver('installation_repositories', {
      action: 'removed',
      installation: { id: INSTALLATION_ID },
      repositories_added: [],
      repositories_removed: [{ id: 77 }],
    });
    expect((await RepositoryModel.findOne({ githubId: 77 }))!.removedAt).toBeInstanceOf(Date);

    await deliver('installation', { action: 'deleted', installation: { id: INSTALLATION_ID } });
    expect(await GithubInstallationModel.findOne({ installationId: INSTALLATION_ID })).toMatchObject({ status: 'deleted' });
    const push = await deliver('push', pushPayload([{ id: 'late', message: 'WEB-1' }]));
    expect(push.body.data.status).toBe('ignored');
  });
});

describe('push', () => {
  it('stores commits and links the tasks they mention', async () => {
    const { tasks } = await setup();
    const res = await deliver(
      'push',
      pushPayload([
        { id: 'aaa111', message: 'Fix navbar WEB-1 and web-2\n\nDetails here' },
        { id: 'bbb222', message: 'Unrelated, mentions NOPE-9 and WEB-99' },
      ]),
    );
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'processed', details: { commits: 2, linkedTasks: ['WEB-1', 'WEB-2'] } });

    const commit = await CommitModel.findOne({ sha: 'aaa111' });
    expect(commit).toMatchObject({ authorName: 'Arjun Singh', authorLogin: 'arjun', branch: 'main' });
    expect(JSON.stringify(commit)).not.toContain('arjun@example.com'); // emails are not stored
    expect(await TaskLinkModel.countDocuments({ kind: 'commit' })).toBe(2);
    expect(await TaskLinkModel.countDocuments({ task: tasks[2].id })).toBe(0);
  });

  it('does not duplicate commits or links when the same commits are pushed again', async () => {
    await setup();
    await deliver('push', pushPayload([{ id: 'dup1', message: 'WEB-1' }]));
    await deliver('push', { ...pushPayload([{ id: 'dup1', message: 'WEB-1' }]), ref: 'refs/heads/release' });
    expect(await CommitModel.countDocuments({ sha: 'dup1' })).toBe(1);
    expect((await CommitModel.findOne({ sha: 'dup1' }))!.branch).toBe('main');
    expect(await TaskLinkModel.countDocuments()).toBe(1);
  });

  it('only links tasks of the organization the installation belongs to', async () => {
    const { tasks } = await setup();
    const other = await signUp(app, 'Other');
    const otherOrg = await createOrg(other.agent, 'Other Co');
    const otherProject = (await other.agent.post(`/api/v1/organizations/${otherOrg.id}/projects`).send({ name: 'Web', key: 'WEB' })).body.data.project;
    const otherTask = (await other.agent.post(`/api/v1/organizations/${otherOrg.id}/projects/${otherProject.id}/tasks`).send({ title: 'Theirs' })).body.data.task;
    expect(otherTask.key).toBe('WEB-1');

    await deliver('push', pushPayload([{ id: 'iso1', message: 'Fix WEB-1' }]));
    const links = await TaskLinkModel.find();
    expect(links).toHaveLength(1);
    expect(String(links[0]!.task)).toBe(tasks[0].id);
  });

  it('ignores a branch deletion', async () => {
    await setup();
    const res = await deliver('push', { ...pushPayload([]), deleted: true });
    expect(res.body.data.status).toBe('ignored');
  });
});

describe('pull requests and reviews', () => {
  it('stores a pull request and links tasks from its branch, title and description', async () => {
    await setup();
    const res = await deliver('pull_request', prPayload('opened'));
    expect(res.body.data).toMatchObject({ status: 'processed', details: { pullRequest: 7 } });
    expect(res.body.data.details.linkedTasks.sort()).toEqual(['WEB-1', 'WEB-2']);
    expect(await PullRequestModel.findOne({ number: 7 })).toMatchObject({ state: 'open', merged: false, headRef: 'web-1-navbar' });
  });

  it('follows the pull request to merged, and ignores an older event that arrives late', async () => {
    await setup();
    await deliver('pull_request', prPayload('opened'));
    await deliver('pull_request', prPayload('closed', { state: 'closed', merged: true, merged_at: '2026-12-29T12:00:00Z', closed_at: '2026-12-29T12:00:00Z', updated_at: '2026-12-29T12:00:00Z' }));
    // An "edited" event from before the merge, delivered late.
    await deliver('pull_request', prPayload('edited', { title: 'Old title', updated_at: '2026-12-29T10:00:00Z' }));

    const pr = await PullRequestModel.findOne({ number: 7 });
    expect(pr).toMatchObject({ state: 'closed', merged: true, title: 'Navbar fixes' });
    expect(await PullRequestModel.countDocuments()).toBe(1);
  });

  it('works out the review decision per reviewer', async () => {
    await setup();
    const review = (login: string, state: string, action = 'submitted') =>
      deliver('pull_request_review', { ...prPayload(action), review: { user: { login }, state, submitted_at: '2026-12-29T11:00:00Z' } });

    await review('priya', 'approved');
    expect((await PullRequestModel.findOne({ number: 7 }))!.reviewDecision).toBe('approved');

    await review('shreya', 'changes_requested');
    expect((await PullRequestModel.findOne({ number: 7 }))!.reviewDecision).toBe('changes_requested');

    await review('shreya', 'commented'); // a comment does not change her decision
    expect((await PullRequestModel.findOne({ number: 7 }))!.reviewDecision).toBe('changes_requested');

    await review('shreya', 'dismissed', 'dismissed');
    const pr = await PullRequestModel.findOne({ number: 7 });
    expect(pr!.reviewDecision).toBe('approved');
    expect(pr!.reviews.map((r) => r.login)).toEqual(['priya']);
  });
});

describe('GET /organizations/:orgId/tasks/:taskId/github', () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    ctx = await setup();
    await deliver('push', pushPayload([{ id: 'abcdef1234567', message: 'Fix WEB-1 navbar\n\nlonger text' }]));
    await deliver('pull_request', prPayload('closed', { state: 'closed', merged: true, merged_at: '2026-12-29T12:00:00Z', updated_at: '2026-12-29T12:00:00Z' }));
  });

  it("lists the task's pull requests and commits", async () => {
    const res = await ctx.owner.agent.get(`/api/v1/organizations/${ctx.org.id}/tasks/${ctx.tasks[0].id}/github`);
    expect(res.status).toBe(200);
    expect(res.body.data.pullRequests).toEqual([
      expect.objectContaining({ repository: 'acme/website', number: 7, state: 'merged', reviewDecision: 'none' }),
    ]);
    expect(res.body.data.commits).toEqual([
      expect.objectContaining({ repository: 'acme/website', shortSha: 'abcdef1', message: 'Fix WEB-1 navbar', branch: 'main' }),
    ]);

    const empty = await ctx.owner.agent.get(`/api/v1/organizations/${ctx.org.id}/tasks/${ctx.tasks[2].id}/github`);
    expect(empty.body.data).toEqual({ pullRequests: [], commits: [] });
  });

  it('is hidden from people outside the organization', async () => {
    const outsider = await signUp(app, 'Outsider');
    const res = await outsider.agent.get(`/api/v1/organizations/${ctx.org.id}/tasks/${ctx.tasks[0].id}/github`);
    expect(res.status).toBe(404);
  });
});
