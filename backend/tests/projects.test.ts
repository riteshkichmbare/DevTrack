import { describe, expect, it } from 'vitest';
import type request from 'supertest';
import { createApp } from '../src/app.js';
import { ProjectModel } from '../src/models/project.model.js';
import { keyWithNumber, suggestKey } from '../src/utils/projectKey.js';
import { removeUserFromOrganizationProjects } from '../src/utils/projectMembership.js';
import { useTestDatabase } from './helpers/db.js';
import { addMember, createOrg, signUp } from './helpers/users.js';

const app = createApp();
useTestDatabase('projects');

type Agent = ReturnType<typeof request.agent>;

/** Alice owns the organization; Pat is a project manager, Dev a developer, Ann an admin. */
async function team() {
  const alice = await signUp(app, 'Alice');
  const pat = await signUp(app, 'Pat');
  const dev = await signUp(app, 'Dev');
  const ann = await signUp(app, 'Ann');
  const org = await createOrg(alice.agent, 'College Project');
  await addMember(org.id, pat.id, 'project_manager');
  await addMember(org.id, dev.id, 'developer');
  await addMember(org.id, ann.id, 'admin');
  const url = `/api/v1/organizations/${org.id}/projects`;
  return { alice, pat, dev, ann, org, url };
}

async function createProject(agent: Agent, url: string, body: Record<string, unknown>) {
  const res = await agent.post(url).send(body);
  if (res.status !== 201) throw new Error(`create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.project as { id: string; key: string; name: string };
}

describe('project keys', () => {
  it.each([
    ['DevTrack Mobile', 'DM'],
    ['Website', 'WEB'],
    ['customer support portal redesign now', 'CSPR'],
    ['2024 Launch', 'LAU'],
    ['X', 'XX'],
    ['!!!', 'PRJ'],
  ])('suggests %s -> %s', (name, key) => {
    expect(suggestKey(name)).toBe(key);
  });

  it('numbers keys without going over 6 characters', () => {
    expect(keyWithNumber('WEB', 2)).toBe('WEB2');
    expect(keyWithNumber('ABCDEF', 12)).toBe('ABCD12');
  });
});

describe('POST /projects', () => {
  it('creates a project with an automatic key; the creator becomes a member', async () => {
    const { alice, url } = await team();

    const res = await alice.agent.post(url).send({ name: 'DevTrack Mobile', description: 'The app' });

    expect(res.status).toBe(201);
    expect(res.body.data.project).toMatchObject({
      name: 'DevTrack Mobile',
      key: 'DM',
      description: 'The app',
      status: 'active',
      lead: null,
      memberCount: 1,
      canManage: true,
    });
    expect(res.body.data.project.members[0]).toMatchObject({ userId: alice.id, name: 'Alice' });
    expect(res.body.data.project).not.toHaveProperty('taskCounter');
  });

  it('accepts a custom key (made uppercase)', async () => {
    const { alice, url } = await team();
    const project = await createProject(alice.agent, url, { name: 'Website', key: 'site2' });
    expect(project.key).toBe('SITE2');
  });

  it('picks the next free automatic key', async () => {
    const { alice, url } = await team();
    await createProject(alice.agent, url, { name: 'Website' });
    const second = await createProject(alice.agent, url, { name: 'Web Ops' }); // "WO"
    const third = await createProject(alice.agent, url, { name: 'Webinars' }); // "WEB" is taken
    expect(second.key).toBe('WO');
    expect(third.key).toBe('WEB2');
  });

  it('returns 409 for a key already used in the organization', async () => {
    const { alice, url } = await team();
    await createProject(alice.agent, url, { name: 'Website', key: 'WEB' });
    const res = await alice.agent.post(url).send({ name: 'Other', key: 'web' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it.each([
    ['a key starting with a digit', { name: 'Website', key: '1WEB' }],
    ['a key that is too long', { name: 'Website', key: 'ABCDEFG' }],
    ['a key with symbols', { name: 'Website', key: 'WE-B' }],
    ['a name that is too short', { name: 'W' }],
    ['a description that is too long', { name: 'Website', description: 'x'.repeat(2001) }],
  ])('returns 400 for %s', async (_label, body) => {
    const { alice, url } = await team();
    const res = await alice.agent.post(url).send(body);
    expect(res.status).toBe(400);
  });

  it('sets the lead and members; the lead is always a member', async () => {
    const { pat, dev, url } = await team();
    const res = await pat.agent.post(url).send({ name: 'Website', leadId: pat.id, memberIds: [dev.id] });

    expect(res.status).toBe(201);
    expect(res.body.data.project.lead).toMatchObject({ userId: pat.id, name: 'Pat' });
    expect(res.body.data.project.members.map((m: { name: string }) => m.name).sort()).toEqual(['Dev', 'Pat']);
  });

  it('lets project managers and admins create, but not developers', async () => {
    const { pat, ann, dev, url } = await team();
    expect((await pat.agent.post(url).send({ name: 'By PM' })).status).toBe(201);
    expect((await ann.agent.post(url).send({ name: 'By Admin' })).status).toBe(201);
    expect((await dev.agent.post(url).send({ name: 'By Dev' })).status).toBe(403);
  });

  it('returns 400 when a lead or member is not in the organization', async () => {
    const { alice, url } = await team();
    const outsider = await signUp(app, 'Olga');

    const asLead = await alice.agent.post(url).send({ name: 'Website', leadId: outsider.id });
    const asMember = await alice.agent.post(url).send({ name: 'Website', memberIds: [outsider.id] });

    expect(asLead.status).toBe(400);
    expect(asMember.status).toBe(400);
    expect(await ProjectModel.countDocuments()).toBe(0);
  });
});

describe('GET /projects/key-suggestion', () => {
  it('suggests a free key', async () => {
    const { alice, url } = await team();
    await createProject(alice.agent, url, { name: 'Website' });

    const res = await alice.agent.get(`${url}/key-suggestion`).query({ name: 'Webinars' });

    expect(res.status).toBe(200);
    expect(res.body.data.key).toBe('WEB2');
  });

  it('is not available to developers', async () => {
    const { dev, url } = await team();
    expect((await dev.agent.get(`${url}/key-suggestion`).query({ name: 'Website' })).status).toBe(403);
  });
});

describe('GET /projects', () => {
  it('lists active projects A-Z by default, and archived ones on request', async () => {
    const { alice, url } = await team();
    await createProject(alice.agent, url, { name: 'zeta' });
    await createProject(alice.agent, url, { name: 'Alpha' });
    const old = await createProject(alice.agent, url, { name: 'Old Thing' });
    await alice.agent.post(`${url}/${old.id}/archive`);

    const active = await alice.agent.get(url);
    const archived = await alice.agent.get(url).query({ status: 'archived' });

    expect(active.body.data.projects.map((p: { name: string }) => p.name)).toEqual(['Alpha', 'zeta']);
    expect(archived.body.data.projects.map((p: { name: string }) => p.name)).toEqual(['Old Thing']);
  });

  it('every member can view; ?mine=true shows only my projects', async () => {
    const { alice, dev, url } = await team();
    await createProject(alice.agent, url, { name: 'With Dev', memberIds: [dev.id] });
    await createProject(alice.agent, url, { name: 'Without Dev' });

    const all = await dev.agent.get(url);
    const mine = await dev.agent.get(url).query({ mine: 'true' });

    expect(all.body.data.projects).toHaveLength(2);
    expect(mine.body.data.projects.map((p: { name: string }) => p.name)).toEqual(['With Dev']);
    expect(all.body.data.projects.every((p: { canManage: boolean }) => !p.canManage)).toBe(true);
  });
});

describe('GET /projects/:projectKey (readable links)', () => {
  it('finds a project by its key, in any letter case, only inside the organization in the URL', async () => {
    const { alice, url } = await team();
    const web = await createProject(alice.agent, url, { name: 'Website', key: 'WEB' });

    const upper = await alice.agent.get(`${url}/WEB`);
    const lower = await alice.agent.get(`${url}/web`);
    expect(upper.status).toBe(200);
    expect(upper.body.data.project.id).toBe(web.id);
    expect(lower.body.data.project.id).toBe(web.id);

    expect((await alice.agent.get(`${url}/NOPE`)).status).toBe(404);
    expect((await alice.agent.get(`${url}/not-a-key!`)).status).toBe(404);

    // The same key in another organization is not reachable through this one.
    const bob = await signUp(app, 'Bob');
    const other = await createOrg(bob.agent, 'Other Org');
    await createProject(bob.agent, `/api/v1/organizations/${other.id}/projects`, { name: 'Bob Site', key: 'BOB' });
    expect((await alice.agent.get(`${url}/BOB`)).status).toBe(404);
  });
});

describe('PATCH /projects/:projectId', () => {
  it('lets the owner rename, change the description and set the lead', async () => {
    const { alice, pat, url } = await team();
    const project = await createProject(alice.agent, url, { name: 'Website' });

    const res = await alice.agent
      .patch(`${url}/${project.id}`)
      .send({ name: 'Website v2', description: 'New site', leadId: pat.id });

    expect(res.status).toBe(200);
    expect(res.body.data.project).toMatchObject({ name: 'Website v2', description: 'New site', key: 'WEB' });
    expect(res.body.data.project.lead.userId).toBe(pat.id);
    expect(res.body.data.project.members.some((m: { userId: string }) => m.userId === pat.id)).toBe(true);
  });

  it('lets a project manager edit only projects they lead', async () => {
    const { alice, pat, url } = await team();
    const led = await createProject(alice.agent, url, { name: 'Led by Pat', leadId: pat.id });
    const notLed = await createProject(alice.agent, url, { name: 'Not led by Pat' });

    expect((await pat.agent.patch(`${url}/${led.id}`).send({ name: 'Renamed' })).status).toBe(200);
    expect((await pat.agent.patch(`${url}/${notLed.id}`).send({ name: 'Renamed' })).status).toBe(403);
  });

  it('returns 403 for a developer, even one on the project', async () => {
    const { alice, dev, url } = await team();
    const project = await createProject(alice.agent, url, { name: 'Website', memberIds: [dev.id] });
    expect((await dev.agent.patch(`${url}/${project.id}`).send({ name: 'Hacked' })).status).toBe(403);
  });

  it('refuses to change the key', async () => {
    const { alice, url } = await team();
    const project = await createProject(alice.agent, url, { name: 'Website' });

    const res = await alice.agent.patch(`${url}/${project.id}`).send({ key: 'NEW' });

    expect(res.status).toBe(400);
    expect((await ProjectModel.findById(project.id))?.key).toBe('WEB');
  });

  it('removes the lead with leadId: null', async () => {
    const { alice, pat, url } = await team();
    const project = await createProject(alice.agent, url, { name: 'Website', leadId: pat.id });
    const res = await alice.agent.patch(`${url}/${project.id}`).send({ leadId: null });
    expect(res.body.data.project.lead).toBeNull();
  });

  it('returns 400 for an empty update', async () => {
    const { alice, url } = await team();
    const project = await createProject(alice.agent, url, { name: 'Website' });
    expect((await alice.agent.patch(`${url}/${project.id}`).send({})).status).toBe(400);
  });
});

describe('archive, restore and delete', () => {
  it('makes an archived project read-only until restored', async () => {
    const { alice, url } = await team();
    const project = await createProject(alice.agent, url, { name: 'Website' });

    const archived = await alice.agent.post(`${url}/${project.id}/archive`);
    expect(archived.body.data.project.status).toBe('archived');
    expect(archived.body.data.project.archivedAt).toBeTypeOf('string');

    const edit = await alice.agent.patch(`${url}/${project.id}`).send({ name: 'Nope' });
    expect(edit.status).toBe(409);
    expect(edit.body.error.code).toBe('PROJECT_ARCHIVED');

    const restored = await alice.agent.post(`${url}/${project.id}/restore`);
    expect(restored.body.data.project).toMatchObject({ status: 'active', archivedAt: null });
    expect((await alice.agent.patch(`${url}/${project.id}`).send({ name: 'Yes' })).status).toBe(200);
  });

  it('only deletes archived projects', async () => {
    const { alice, url } = await team();
    const project = await createProject(alice.agent, url, { name: 'Website' });

    const early = await alice.agent.delete(`${url}/${project.id}`);
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe('PROJECT_NOT_ARCHIVED');

    await alice.agent.post(`${url}/${project.id}/archive`);
    expect((await alice.agent.delete(`${url}/${project.id}`)).status).toBe(200);
    expect(await ProjectModel.findById(project.id)).toBeNull();
  });

  it('lets admins delete, but not the project manager who leads it', async () => {
    const { alice, pat, ann, url } = await team();
    const project = await createProject(alice.agent, url, { name: 'Website', leadId: pat.id });
    await pat.agent.post(`${url}/${project.id}/archive`); // the lead may archive

    expect((await pat.agent.delete(`${url}/${project.id}`)).status).toBe(403);
    expect((await ann.agent.delete(`${url}/${project.id}`)).status).toBe(200);
  });
});

describe('project members', () => {
  it('adds and removes members; adding twice is harmless', async () => {
    const { alice, dev, url } = await team();
    const project = await createProject(alice.agent, url, { name: 'Website' });

    await alice.agent.post(`${url}/${project.id}/members`).send({ userId: dev.id });
    const twice = await alice.agent.post(`${url}/${project.id}/members`).send({ userId: dev.id });
    expect(twice.status).toBe(200);
    expect(twice.body.data.project.members.filter((m: { userId: string }) => m.userId === dev.id)).toHaveLength(1);

    const removed = await alice.agent.delete(`${url}/${project.id}/members/${dev.id}`);
    expect(removed.body.data.project.members.some((m: { userId: string }) => m.userId === dev.id)).toBe(false);
  });

  it('removing the lead also clears the lead', async () => {
    const { alice, pat, url } = await team();
    const project = await createProject(alice.agent, url, { name: 'Website', leadId: pat.id });
    const res = await alice.agent.delete(`${url}/${project.id}/members/${pat.id}`);
    expect(res.body.data.project.lead).toBeNull();
  });

  it('returns 400 for someone outside the organization', async () => {
    const { alice, url } = await team();
    const outsider = await signUp(app, 'Olga');
    const project = await createProject(alice.agent, url, { name: 'Website' });

    const res = await alice.agent.post(`${url}/${project.id}/members`).send({ userId: outsider.id });

    expect(res.status).toBe(400);
    expect((await ProjectModel.findById(project.id))?.members).toHaveLength(1);
  });

  it('returns 400 for a malformed user id instead of crashing', async () => {
    const { alice, url } = await team();
    const project = await createProject(alice.agent, url, { name: 'Website' });
    expect((await alice.agent.delete(`${url}/${project.id}/members/not-an-id`)).status).toBe(400);
  });

  it('developers cannot change members; archived projects cannot either', async () => {
    const { alice, dev, pat, url } = await team();
    const project = await createProject(alice.agent, url, { name: 'Website' });

    expect((await dev.agent.post(`${url}/${project.id}/members`).send({ userId: dev.id })).status).toBe(403);

    await alice.agent.post(`${url}/${project.id}/archive`);
    expect((await alice.agent.post(`${url}/${project.id}/members`).send({ userId: pat.id })).status).toBe(409);
  });
});

describe('removeUserFromOrganizationProjects (for the invitations/members work)', () => {
  it('takes the user off every project of that organization and clears them as lead', async () => {
    const { alice, pat, org, url } = await team();
    await createProject(alice.agent, url, { name: 'One', leadId: pat.id });
    await createProject(alice.agent, url, { name: 'Two', memberIds: [pat.id] });

    await removeUserFromOrganizationProjects(org.id, pat.id);

    const projects = await ProjectModel.find({ organization: org.id });
    for (const p of projects) {
      expect(p.members.some((m) => String(m.user) === pat.id)).toBe(false);
      expect(p.lead).toBeNull();
    }
  });
});
