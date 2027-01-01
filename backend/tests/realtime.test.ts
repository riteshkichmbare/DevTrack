import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../src/app.js';
import { attachRealtime, closeRealtime } from '../src/realtime/io.js';
import { UserModel } from '../src/models/user.model.js';
import { useTestDatabase } from './helpers/db.js';
import { addMember } from './helpers/users.js';
import { connectSocket, joinProject, registerWithCookie, type ClientSocket } from './helpers/sockets.js';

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

async function connect(cookie?: string) {
  const socket = await connectSocket(port, cookie);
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
