import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { attachRealtime, closeRealtime } from '../src/realtime/io.js';
import { UserModel } from '../src/models/user.model.js';
import { linkMentionedTasks } from '../src/utils/taskKeys.js';
import { useTestDatabase } from './helpers/db.js';
import { addMember } from './helpers/users.js';
import { connectSocket, joinProject, nextEvent, noEvent, registerWithCookie, type ClientSocket } from './helpers/sockets.js';

const app = createApp();
useTestDatabase('realtime');

let server: Server;
let port: number;
const open: ClientSocket[] = [];

beforeAll(async () => {
  server = createServer(app);
  attachRealtime(server);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  port = (server.address() as AddressInfo).port;
});

afterEach(() => {
  while (open.length) open.pop()!.close();
});

afterAll(async () => {
  await closeRealtime();
  await new Promise((resolve) => server.close(resolve));
});

async function connect(cookie?: string, origin?: string) {
  const socket = await connectSocket(port, cookie, origin);
  open.push(socket);
  return socket;
}

/** Owner creates an org and a project; Member is in the org but not on the project. */
async function team() {
  const owner = await registerWithCookie(app, 'Owner');
  const member = await registerWithCookie(app, 'Member');
  const stranger = await registerWithCookie(app, 'Stranger');
  const orgRes = await request(app).post('/api/v1/organizations').set('Cookie', owner.cookie).send({ name: 'Acme' });
  const orgId = orgRes.body.data.organization.id as string;
  await addMember(orgId, member.id, 'developer');
  const projectRes = await request(app)
    .post(`/api/v1/organizations/${orgId}/projects`)
    .set('Cookie', owner.cookie)
    .send({ name: 'Website' });
  const otherOrg = await request(app).post('/api/v1/organizations').set('Cookie', stranger.cookie).send({ name: 'Other' });
  const otherProject = await request(app)
    .post(`/api/v1/organizations/${otherOrg.body.data.organization.id}/projects`)
    .set('Cookie', stranger.cookie)
    .send({ name: 'Secret' });
  return {
    owner,
    member,
    stranger,
    orgId,
    projectId: projectRes.body.data.project.id as string,
    otherProjectId: otherProject.body.data.project.id as string,
  };
}

describe('realtime connection', () => {
  it('rejects a socket without a cookie', async () => {
    await expect(connect()).rejects.toThrow();
  });

  it('rejects a tampered cookie', async () => {
    await expect(connect('devtrack_token=abc')).rejects.toThrow();
  });

  it('rejects a token issued before a password change', async () => {
    const user = await registerWithCookie(app, 'Reset');
    await UserModel.updateOne({ _id: user.id }, { $set: { passwordChangedAt: new Date(Date.now() + 60_000) } });
    await expect(connect(user.cookie)).rejects.toThrow();
  });

  it('rejects a browser connection from another site', async () => {
    const user = await registerWithCookie(app, 'Victim');
    await expect(connect(user.cookie, 'https://evil.example')).rejects.toThrow();
  });

  it('accepts a browser connection from the app itself', async () => {
    const user = await registerWithCookie(app, 'Visitor');
    await expect(connect(user.cookie, new URL(env.CLIENT_URL).origin)).resolves.toBeTruthy();
  });

  it('lets an org member join a project room', async () => {
    const { member, projectId } = await team();
    const socket = await connect(member.cookie);
    expect(await joinProject(socket, projectId)).toEqual({ ok: true });
  });

  it('refuses a project in another organization', async () => {
    const { member, otherProjectId } = await team();
    const socket = await connect(member.cookie);
    expect(await joinProject(socket, otherProjectId)).toEqual({ ok: false });
  });

  it('refuses an unknown or malformed project id', async () => {
    const { member } = await team();
    const socket = await connect(member.cookie);
    expect(await joinProject(socket, 'nope')).toEqual({ ok: false });
    expect(await joinProject(socket, String(new Types.ObjectId()))).toEqual({ ok: false });
  });
});

/** Owner and Member both on project "Website", each with a socket in its room; Bystander is in the org only. */
async function liveTeam() {
  const owner = await registerWithCookie(app, 'Owner');
  const member = await registerWithCookie(app, 'Member');
  const bystander = await registerWithCookie(app, 'Bystander');
  const orgRes = await request(app).post('/api/v1/organizations').set('Cookie', owner.cookie).send({ name: 'Acme' });
  const orgId = orgRes.body.data.organization.id as string;
  await addMember(orgId, member.id, 'developer');
  await addMember(orgId, bystander.id, 'developer');
  const projectRes = await request(app)
    .post(`/api/v1/organizations/${orgId}/projects`)
    .set('Cookie', owner.cookie)
    .send({ name: 'Website', memberIds: [member.id] });
  const projectId = projectRes.body.data.project.id as string;

  const ownerSocket = await connect(owner.cookie);
  const memberSocket = await connect(member.cookie);
  const bystanderSocket = await connect(bystander.cookie);
  await joinProject(ownerSocket, projectId);
  await joinProject(memberSocket, projectId);

  const asOwner = (method: 'post' | 'patch' | 'delete', url: string) =>
    request(app)[method](`/api/v1/organizations/${orgId}${url}`).set('Cookie', owner.cookie).set('X-Socket-Id', ownerSocket.id!);
  const createTask = async (body: Record<string, unknown> = { title: 'Write copy' }) => {
    const res = await asOwner('post', `/projects/${projectId}/tasks`).send(body);
    expect(res.status).toBe(201);
    return res.body.data.task as { id: string };
  };
  return { owner, member, bystander, orgId, projectId, ownerSocket, memberSocket, bystanderSocket, asOwner, createTask };
}

describe('realtime events', () => {
  it('task:created reaches others but not the sender', async () => {
    const t = await liveTeam();
    const received = nextEvent<{ projectId: string; task: Record<string, unknown> }>(t.memberSocket, 'task:created');
    const senderQuiet = noEvent(t.ownerSocket, 'task:created');
    const task = await t.createTask();

    const payload = await received;
    expect(payload.projectId).toBe(t.projectId);
    expect(payload.task.id).toBe(task.id);
    expect(payload.task.title).toBe('Write copy');
    expect(payload.task.canDelete).toBeUndefined();
    expect(await senderQuiet).toBe(true);
  });

  it('PATCH and POST /move emit task:updated', async () => {
    const t = await liveTeam();
    const task = await t.createTask();

    let next = nextEvent<{ task: { status: string }; renumbered: boolean }>(t.memberSocket, 'task:updated');
    await t.asOwner('patch', `/tasks/${task.id}`).send({ status: 'in_progress' }).expect(200);
    expect(await next).toMatchObject({ task: { status: 'in_progress' }, renumbered: false });

    next = nextEvent(t.memberSocket, 'task:updated');
    await t.asOwner('post', `/tasks/${task.id}/move`).send({ status: 'in_review' }).expect(200);
    expect(await next).toMatchObject({ task: { status: 'in_review' }, renumbered: false });
  });

  it('DELETE emits task:deleted', async () => {
    const t = await liveTeam();
    const task = await t.createTask();
    const next = nextEvent(t.memberSocket, 'task:deleted');
    await t.asOwner('delete', `/tasks/${task.id}`).expect(200);
    expect(await next).toEqual({ projectId: t.projectId, taskId: task.id });
  });

  it('comment create, edit and delete emit ids only', async () => {
    const t = await liveTeam();
    const task = await t.createTask();

    let next = nextEvent<Record<string, unknown>>(t.memberSocket, 'comment:created');
    const created = await t.asOwner('post', `/tasks/${task.id}/comments`).send({ body: 'Looks good' }).expect(201);
    const commentId = created.body.data.comment.id as string;
    expect(await next).toEqual({ projectId: t.projectId, taskId: task.id, commentId });

    next = nextEvent(t.memberSocket, 'comment:updated');
    await t.asOwner('patch', `/tasks/${task.id}/comments/${commentId}`).send({ body: 'Looks great' }).expect(200);
    expect(await next).toEqual({ projectId: t.projectId, taskId: task.id, commentId });

    next = nextEvent(t.memberSocket, 'comment:deleted');
    await t.asOwner('delete', `/tasks/${task.id}/comments/${commentId}`).expect(200);
    expect(await next).toEqual({ projectId: t.projectId, taskId: task.id, commentId });
  });

  it("assigning someone sends notification:created to their user room only", async () => {
    const t = await liveTeam();
    const bystanderQuiet = noEvent(t.bystanderSocket, 'notification:created', 500);
    const next = nextEvent<{ id: string }>(t.memberSocket, 'notification:created');
    await t.createTask({ title: 'Fix navbar', assigneeId: t.member.id });
    expect(typeof (await next).id).toBe('string');
    expect(await bystanderQuiet).toBe(true);
  });

  it('linking a commit or pull request emits github:changed with the task ids', async () => {
    const t = await liveTeam();
    const task = await t.createTask();
    const project = await request(app).get(`/api/v1/organizations/${t.orgId}/projects/${t.projectId}`).set('Cookie', t.owner.cookie);
    const key = project.body.data.project.key as string;
    const next = nextEvent(t.memberSocket, 'github:changed');
    await linkMentionedTasks(new Types.ObjectId(t.orgId), 'commit', new Types.ObjectId(), [`Fix ${key}-1`]);
    expect(await next).toEqual({ projectId: t.projectId, taskIds: [task.id] });
  });

  it('a member removed from the organization is disconnected and gets no more events', async () => {
    const t = await liveTeam();
    const dropped = nextEvent(t.memberSocket, 'disconnect');
    await t.asOwner('delete', `/members/${t.member.id}`).expect(200);
    await dropped;
    const quiet = noEvent(t.memberSocket, 'task:created', 500);
    await t.createTask();
    expect(await quiet).toBe(true);
  });

  it('changing the password disconnects that user\'s other sockets', async () => {
    const t = await liveTeam();
    const dropped = nextEvent(t.memberSocket, 'disconnect');
    await request(app)
      .post('/api/v1/auth/change-password')
      .set('Cookie', t.member.cookie)
      .send({ currentPassword: 'Secret123', newPassword: 'Secret456' })
      .expect((r) => expect(r.status).toBeLessThan(300));
    await dropped;
  });

  it('a join followed at once by a leave does not leave the socket in the room', async () => {
    const t = await liveTeam();
    t.memberSocket.emit('project:leave', t.projectId); // leave the room liveTeam joined
    t.memberSocket.emit('project:join', t.projectId, () => {});
    t.memberSocket.emit('project:leave', t.projectId); // arrives while the join is still checking
    await new Promise((r) => setTimeout(r, 300));
    const quiet = noEvent(t.memberSocket, 'task:created', 500);
    await t.createTask();
    expect(await quiet).toBe(true);
  });

  it('checklist changes broadcast task:updated with the checklist', async () => {
    const t = await liveTeam();
    const task = await t.createTask();
    const next = nextEvent<{ task: { checklist: { text: string }[] } }>(t.memberSocket, 'task:updated');
    await t.asOwner('post', `/tasks/${task.id}/checklist`).send({ text: 'Design' }).expect(201);
    expect((await next).task.checklist.map((i) => i.text)).toEqual(['Design']);
  });

  it('a socket not in the project room gets no task events', async () => {
    const t = await liveTeam();
    const quiet = noEvent(t.bystanderSocket, 'task:created', 500);
    await t.createTask();
    expect(await quiet).toBe(true);
  });
});
