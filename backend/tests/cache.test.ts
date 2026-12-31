import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { useTestDatabase } from './helpers/db.js';
import { addMember, createOrg, signUp } from './helpers/users.js';

/*
 * Tests run with the in-memory cache store (no REDIS_URL), which follows the same rules as Redis.
 * X-Cache tells whether a response came from the cache.
 */
const app = createApp();
useTestDatabase('cache');

async function setup() {
  const alice = await signUp(app, 'Alice');
  const dev = await signUp(app, 'Dev');
  const org = await createOrg(alice.agent, 'Cache Co');
  await addMember(org.id, dev.id, 'developer');
  const orgUrl = `/api/v1/organizations/${org.id}`;
  const created = await alice.agent.post(`${orgUrl}/projects`).send({ name: 'Web', key: 'WEB', memberIds: [dev.id] });
  const project = created.body.data.project as { id: string };
  return { alice, dev, org, orgUrl, tasksUrl: `${orgUrl}/projects/${project.id}/tasks` };
}

describe('response cache', () => {
  it('serves a repeat read from the cache, and a change clears it before its response arrives', async () => {
    const { alice, orgUrl, tasksUrl } = await setup();

    const first = await alice.agent.get(`${orgUrl}/tasks/summary`);
    expect(first.headers['x-cache']).toBe('MISS');
    const second = await alice.agent.get(`${orgUrl}/tasks/summary`);
    expect(second.headers['x-cache']).toBe('HIT');
    expect(second.body).toEqual(first.body);

    await alice.agent.post(tasksUrl).send({ title: 'New task' }).expect(201);

    const after = await alice.agent.get(`${orgUrl}/tasks/summary`);
    expect(after.headers['x-cache']).toBe('MISS');
    expect(after.body.data.summary.open).toBe(first.body.data.summary.open + 1);
  });

  it('keeps each user apart: per-user fields are never shared', async () => {
    const { alice, dev, orgUrl } = await setup();

    const asAlice = await alice.agent.get(`${orgUrl}/projects`);
    const asDev = await dev.agent.get(`${orgUrl}/projects`);
    expect(asDev.headers['x-cache']).toBe('MISS');
    expect(asAlice.body.data.projects[0].canManage).toBe(true);
    expect(asDev.body.data.projects[0].canManage).toBe(false);
    expect((await dev.agent.get(`${orgUrl}/projects`)).body.data.projects[0].canManage).toBe(false);
  });

  it('a change in one organization leaves the other cached; a failed change clears nothing', async () => {
    const { alice, orgUrl, tasksUrl } = await setup();
    const other = await createOrg(alice.agent, 'Other Co');
    const otherUrl = `/api/v1/organizations/${other.id}`;

    await alice.agent.get(`${orgUrl}/tasks/insights`);
    await alice.agent.get(`${otherUrl}/tasks/insights`);

    await alice.agent.post(tasksUrl).send({ title: '' }).expect(400); // invalid: nothing changed
    expect((await alice.agent.get(`${orgUrl}/tasks/insights`)).headers['x-cache']).toBe('HIT');

    await alice.agent.post(tasksUrl).send({ title: 'Real change' }).expect(201);
    expect((await alice.agent.get(`${orgUrl}/tasks/insights`)).headers['x-cache']).toBe('MISS');
    expect((await alice.agent.get(`${otherUrl}/tasks/insights`)).headers['x-cache']).toBe('HIT');
  });

  it('caches each query separately', async () => {
    const { alice, orgUrl } = await setup();
    await alice.agent.get(`${orgUrl}/projects?status=active`);
    expect((await alice.agent.get(`${orgUrl}/projects?status=archived`)).headers['x-cache']).toBe('MISS');
    expect((await alice.agent.get(`${orgUrl}/projects?status=active`)).headers['x-cache']).toBe('HIT');
  });

  it('a non-member gets no cached data', async () => {
    const { alice, orgUrl } = await setup();
    await alice.agent.get(`${orgUrl}/tasks/summary`);
    const stranger = await signUp(app, 'Stranger');
    const res = await stranger.agent.get(`${orgUrl}/tasks/summary`);
    expect(res.status).toBe(404);
  });
});
