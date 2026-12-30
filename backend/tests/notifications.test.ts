import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { GithubInstallationModel } from '../src/models/githubInstallation.model.js';
import { NotificationModel } from '../src/models/notification.model.js';
import { signGithubPayload } from '../src/utils/githubSignature.js';
import { mailer } from '../src/utils/mailer.js';
import { useTestDatabase } from './helpers/db.js';
import { addMember, createOrg, signUp } from './helpers/users.js';

useTestDatabase('notifications');
const app = createApp();

let sendSpy: import('vitest').MockInstance<typeof mailer.send>;
beforeEach(() => {
  sendSpy = vi.spyOn(mailer, 'send').mockResolvedValue();
});
afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.BREVO_API_KEY;
});

type Agent = Awaited<ReturnType<typeof signUp>>['agent'];

/** Owner (Olivia) with a project WEB whose members are Olivia, Dev (Dan) and Pat. */
async function setup() {
  const owner = await signUp(app, 'Olivia');
  const org = await createOrg(owner.agent, 'Acme');
  const dev = await signUp(app, 'Dan');
  const pat = await signUp(app, 'Pat');
  await addMember(org.id, dev.id, 'developer');
  await addMember(org.id, pat.id, 'developer');
  const res = await owner.agent
    .post(`/api/v1/organizations/${org.id}/projects`)
    .send({ name: 'Website', key: 'WEB', memberIds: [dev.id, pat.id] });
  expect(res.status).toBe(201);
  return { owner, dev, pat, org, project: res.body.data.project as { id: string } };
}

async function createTask(agent: Agent, orgId: string, projectId: string, body: Record<string, unknown>) {
  const res = await agent.post(`/api/v1/organizations/${orgId}/projects/${projectId}/tasks`).send(body);
  expect(res.status).toBe(201);
  return res.body.data.task as { id: string; key: string };
}

async function inbox(agent: Agent) {
  const res = await agent.get('/api/v1/notifications');
  expect(res.status).toBe(200);
  return res.body.data as { notifications: { id: string; type: string; message: string; link: string | null; read: boolean }[]; unreadCount: number };
}

const emailsTo = (email: string) => sendSpy.mock.calls.filter(([m]) => (m as { to: string }).to === email);

describe('task events', () => {
  it('notifies and emails the person assigned a new task', async () => {
    const { owner, dev, org, project } = await setup();
    const task = await createTask(owner.agent, org.id, project.id, { title: 'Fix navbar', assigneeId: dev.id });

    const { notifications, unreadCount } = await inbox(dev.agent);
    const assigned = notifications.find((n) => n.type === 'task_assigned')!;
    expect(assigned.message).toBe('Olivia assigned you WEB-1: Fix navbar');
    expect(assigned.link).toBe(`/app/o/${org.id}/projects/${project.id}/board?task=${task.id}`);
    expect(unreadCount).toBeGreaterThanOrEqual(1);
    expect(emailsTo(dev.email)).toHaveLength(1);
    expect(emailsTo(dev.email)[0]![0]).toMatchObject({ subject: 'Olivia assigned you WEB-1: Fix navbar' });
  });

  it('does not notify someone who assigns a task to themselves', async () => {
    const { dev, org, project } = await setup();
    await createTask(dev.agent, org.id, project.id, { title: 'Mine', assigneeId: dev.id });
    expect((await inbox(dev.agent)).notifications.filter((n) => n.type === 'task_assigned')).toHaveLength(0);
    expect(emailsTo(dev.email)).toHaveLength(0);
  });

  it('notifies on reassignment but not when the assignee stays the same', async () => {
    const { owner, dev, pat, org, project } = await setup();
    const task = await createTask(owner.agent, org.id, project.id, { title: 'Fix navbar', assigneeId: dev.id });

    await owner.agent.patch(`/api/v1/organizations/${org.id}/tasks/${task.id}`).send({ assigneeId: dev.id, title: 'Fix the navbar' });
    expect((await inbox(dev.agent)).notifications.filter((n) => n.type === 'task_assigned')).toHaveLength(1);

    await owner.agent.patch(`/api/v1/organizations/${org.id}/tasks/${task.id}`).send({ assigneeId: pat.id });
    expect((await inbox(pat.agent)).notifications.filter((n) => n.type === 'task_assigned')).toHaveLength(1);
  });

  it('tells the assignee when someone else changes the status (in-app only by default)', async () => {
    const { owner, dev, org, project } = await setup();
    const task = await createTask(owner.agent, org.id, project.id, { title: 'Fix navbar', assigneeId: dev.id });
    sendSpy.mockClear();

    await owner.agent.post(`/api/v1/organizations/${org.id}/tasks/${task.id}/move`).send({ status: 'in_review' });
    await owner.agent.patch(`/api/v1/organizations/${org.id}/tasks/${task.id}`).send({ status: 'in_review' }); // same status

    const changed = (await inbox(dev.agent)).notifications.filter((n) => n.type === 'task_status_changed');
    expect(changed.map((n) => n.message)).toEqual(['Olivia moved WEB-1 to In Review']);
    expect(emailsTo(dev.email)).toHaveLength(0); // status emails are off by default
  });

  it('does not notify the assignee about their own status change', async () => {
    const { owner, dev, org, project } = await setup();
    const task = await createTask(owner.agent, org.id, project.id, { title: 'Fix navbar', assigneeId: dev.id });
    await dev.agent.patch(`/api/v1/organizations/${org.id}/tasks/${task.id}`).send({ status: 'in_progress' });
    expect((await inbox(dev.agent)).notifications.filter((n) => n.type === 'task_status_changed')).toHaveLength(0);
  });

  it('still saves the task when sending the email fails', async () => {
    const { owner, dev, org, project } = await setup();
    sendSpy.mockRejectedValue(new Error('SMTP is down'));
    const res = await owner.agent
      .post(`/api/v1/organizations/${org.id}/projects/${project.id}/tasks`)
      .send({ title: 'Fix navbar', assigneeId: dev.id });
    expect(res.status).toBe(201);
    expect((await inbox(dev.agent)).notifications.some((n) => n.type === 'task_assigned')).toBe(true);
  });
});

describe('comments', () => {
  it('notifies the assignee and the creator once each, never the commenter', async () => {
    const { owner, dev, pat, org, project } = await setup();
    const task = await createTask(owner.agent, org.id, project.id, { title: 'Fix navbar', assigneeId: dev.id });
    sendSpy.mockClear();

    await pat.agent.post(`/api/v1/organizations/${org.id}/tasks/${task.id}/comments`).send({ body: 'Looks good to me' });

    const forDev = (await inbox(dev.agent)).notifications.filter((n) => n.type === 'task_commented');
    const forOwner = (await inbox(owner.agent)).notifications.filter((n) => n.type === 'task_commented');
    expect(forDev.map((n) => n.message)).toEqual(['Pat commented on WEB-1: Fix navbar']);
    expect(forOwner).toHaveLength(1);
    expect((await inbox(pat.agent)).notifications.filter((n) => n.type === 'task_commented')).toHaveLength(0);
    expect(emailsTo(dev.email)[0]![0]).toMatchObject({ text: expect.stringContaining('"Looks good to me"') });
  });

  it('sends one notification when the assignee is also the creator', async () => {
    const { owner, dev, org, project } = await setup();
    const task = await createTask(owner.agent, org.id, project.id, { title: 'Fix navbar', assigneeId: owner.id });
    await dev.agent.post(`/api/v1/organizations/${org.id}/tasks/${task.id}/comments`).send({ body: 'On it' });
    expect((await inbox(owner.agent)).notifications.filter((n) => n.type === 'task_commented')).toHaveLength(1);
  });
});

describe('projects and invitations', () => {
  it('tells new project members, not the creator', async () => {
    const { owner, dev, pat } = await setup();
    expect((await inbox(dev.agent)).notifications.map((n) => n.message)).toContain('Olivia added you to the project Website');
    expect((await inbox(pat.agent)).notifications.some((n) => n.type === 'added_to_project')).toBe(true);
    expect((await inbox(owner.agent)).notifications.some((n) => n.type === 'added_to_project')).toBe(false);
    expect(emailsTo(dev.email)).toHaveLength(0); // "added to project" emails are off by default
  });

  it('notifies someone with an account when they are invited, without a link', async () => {
    const { owner, org } = await setup();
    const zoe = await signUp(app, 'Zoe');
    const res = await owner.agent.post(`/api/v1/organizations/${org.id}/invitations`).send({ email: zoe.email, role: 'developer' });
    expect(res.status).toBe(201);

    const invited = (await inbox(zoe.agent)).notifications.find((n) => n.type === 'invited_to_org')!;
    expect(invited.message).toBe('Olivia invited you to join Acme. Open the invitation email to accept it.');
    expect(invited.link).toBeNull();
    expect(emailsTo(zoe.email)).toHaveLength(1); // only the invitation email itself
  });
});

describe('pull requests', () => {
  function deliver(event: string, payload: object) {
    const body = JSON.stringify(payload);
    return request(app)
      .post('/api/v1/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('X-GitHub-Event', event)
      .set('X-GitHub-Delivery', `d-${Math.random()}`)
      .set('X-Hub-Signature-256', signGithubPayload(body, 'test-webhook-secret'))
      .send(body);
  }
  const repo = { id: 1, name: 'website', full_name: 'acme/website' };
  const pr = (extra: object) => ({
    id: 50, number: 7, title: 'WEB-1 navbar fixes', body: '', html_url: 'https://github.com/acme/website/pull/7',
    state: 'open', draft: false, merged: false, created_at: '2026-12-30T09:00:00Z', updated_at: '2026-12-30T09:00:00Z',
    user: { login: 'dan' }, head: { ref: 'web-1' }, base: { ref: 'main' }, ...extra,
  });

  it('tells the assignee of a linked task about changes requested and the merge', async () => {
    const { owner, dev, org, project } = await setup();
    await createTask(owner.agent, org.id, project.id, { title: 'Fix navbar', assigneeId: dev.id });
    await GithubInstallationModel.create({ installationId: 5, organization: org.id });

    expect((await deliver('pull_request', { action: 'opened', installation: { id: 5 }, repository: repo, pull_request: pr({}) })).status).toBe(200);
    await deliver('pull_request_review', {
      action: 'submitted', installation: { id: 5 }, repository: repo,
      review: { user: { login: 'olivia' }, state: 'changes_requested', submitted_at: '2026-12-30T10:00:00Z' },
      pull_request: pr({ updated_at: '2026-12-30T10:00:00Z' }),
    });
    await deliver('pull_request', {
      action: 'closed', installation: { id: 5 }, repository: repo,
      pull_request: pr({ state: 'closed', merged: true, merged_at: '2026-12-30T11:00:00Z', updated_at: '2026-12-30T11:00:00Z' }),
    });

    const messages = (await inbox(dev.agent)).notifications.filter((n) => n.type.startsWith('pr_')).map((n) => n.message);
    expect(messages).toEqual([
      'Pull request #7 "WEB-1 navbar fixes" for WEB-1 was merged',
      'Changes were requested on pull request #7 for WEB-1',
    ]);
  });
});

describe('the notifications API', () => {
  it('marks one and then all as read, and keeps other people out', async () => {
    const { owner, dev, org, project } = await setup();
    await createTask(owner.agent, org.id, project.id, { title: 'A', assigneeId: dev.id });
    await createTask(owner.agent, org.id, project.id, { title: 'B', assigneeId: dev.id });

    const before = await inbox(dev.agent);
    expect(before.unreadCount).toBe(3); // added to project + 2 assignments
    const first = before.notifications[0]!;

    expect((await owner.agent.post(`/api/v1/notifications/${first.id}/read`)).status).toBe(404);
    const read = await dev.agent.post(`/api/v1/notifications/${first.id}/read`);
    expect(read.status).toBe(200);
    expect(read.body.data.unreadCount).toBe(2);
    expect((await dev.agent.get('/api/v1/notifications/unread-count')).body.data.unreadCount).toBe(2);

    const all = await dev.agent.post('/api/v1/notifications/read-all');
    expect(all.body.data.updated).toBe(2);
    expect((await inbox(dev.agent)).notifications.every((n) => n.read)).toBe(true);
  });

  it('pages newest first', async () => {
    const { dev, org } = await setup();
    await NotificationModel.deleteMany({});
    await NotificationModel.insertMany(
      Array.from({ length: 5 }, (_, i) => ({ user: dev.id, organization: org.id, type: 'added_to_project', data: { projectName: `P${i}` } })),
    );
    const page1 = await dev.agent.get('/api/v1/notifications?limit=3');
    expect(page1.body.data.notifications.map((n: { message: string }) => n.message.slice(-2))).toEqual(['P4', 'P3', 'P2']);
    const page2 = await dev.agent.get(`/api/v1/notifications?limit=3&before=${page1.body.data.nextCursor}`);
    expect(page2.body.data.notifications).toHaveLength(2);
    expect(page2.body.data.nextCursor).toBeNull();
  });

  it('reads and saves email preferences, and respects them', async () => {
    const { owner, dev, org, project } = await setup();
    const settings = await dev.agent.get('/api/v1/notifications/settings');
    expect(settings.body.data.email).toEqual({ assigned: true, comments: true, statusChanges: false, pullRequests: false, projectAdded: false, announcements: true });

    const saved = await dev.agent.patch('/api/v1/notifications/settings').send({ email: { assigned: false, statusChanges: true } });
    expect(saved.body.data.email).toMatchObject({ assigned: false, statusChanges: true, comments: true });
    expect((await dev.agent.patch('/api/v1/notifications/settings').send({ email: { nonsense: true } })).status).toBe(400);

    sendSpy.mockClear();
    const task = await createTask(owner.agent, org.id, project.id, { title: 'A', assigneeId: dev.id });
    expect(emailsTo(dev.email)).toHaveLength(0); // assignment emails turned off
    await owner.agent.post(`/api/v1/organizations/${org.id}/tasks/${task.id}/move`).send({ status: 'blocked' });
    expect(emailsTo(dev.email)).toHaveLength(1); // status emails turned on
  });

  it('needs a login', async () => {
    expect((await request(app).get('/api/v1/notifications')).status).toBe(401);
  });
});

describe('email transport', () => {
  it('uses Brevo\'s web API when BREVO_API_KEY is set', async () => {
    sendSpy.mockRestore();
    process.env.BREVO_API_KEY = 'test-brevo-key';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"messageId":"1"}', { status: 201 }));

    await mailer.send({ to: 'dan@example.com', subject: 'Hi', text: 'Hello', html: '<p>Hello</p>' });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect((init!.headers as Record<string, string>)['api-key']).toBe('test-brevo-key');
    expect(JSON.parse(init!.body as string)).toMatchObject({
      sender: { name: 'DevTrack', email: 'no-reply@devtrack.local' },
      to: [{ email: 'dan@example.com' }],
      subject: 'Hi',
      textContent: 'Hello',
    });
  });

  it('reports a Brevo error', async () => {
    sendSpy.mockRestore();
    process.env.BREVO_API_KEY = 'bad';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"message":"Key not found"}', { status: 401 }));
    await expect(mailer.send({ to: 'a@b.c', subject: 's', text: 't', html: 'h' })).rejects.toThrow('Brevo API answered 401');
  });
});
