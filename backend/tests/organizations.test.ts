import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { MembershipModel } from '../src/models/membership.model.js';
import { OrganizationModel } from '../src/models/organization.model.js';
import { UserModel } from '../src/models/user.model.js';
import { slugify } from '../src/utils/slug.js';
import { useTestDatabase } from './helpers/db.js';
import { addMember, createOrg, signUp } from './helpers/users.js';

const app = createApp();
useTestDatabase('organizations');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('slugify', () => {
  it.each([
    ['College Project', 'college-project'],
    ['  Café Project #1!  ', 'cafe-project-1'],
    ['---', 'org'],
    ['A'.repeat(80), 'a'.repeat(40)],
  ])('%s -> %s', (name, slug) => {
    expect(slugify(name)).toBe(slug);
  });
});

describe('POST /api/v1/organizations', () => {
  it('creates the organization, makes the creator its owner and their current organization', async () => {
    const alice = await signUp(app, 'Alice');

    const res = await alice.agent.post('/api/v1/organizations').send({ name: 'College Project' });

    expect(res.status).toBe(201);
    expect(res.body.data.organization).toMatchObject({ name: 'College Project', slug: 'college-project', role: 'owner' });
    const orgId = res.body.data.organization.id;

    const membership = await MembershipModel.findOne({ organization: orgId, user: alice.id });
    expect(membership?.role).toBe('owner');

    const me = await alice.agent.get('/api/v1/auth/me');
    expect(me.body.data.user.lastOrganizationId).toBe(orgId);
  });

  it('gives two organizations with the same name different slugs', async () => {
    const alice = await signUp(app, 'Alice');
    const first = await createOrg(alice.agent, 'College Project');
    const second = await createOrg(alice.agent, 'College Project');

    expect(first.slug).toBe('college-project');
    expect(second.slug).toMatch(/^college-project-[a-f0-9]{4}$/);
  });

  it('never uses a reserved slug that would clash with frontend routes', async () => {
    const alice = await signUp(app, 'Alice');
    const org = await createOrg(alice.agent, 'Settings');
    expect(org.slug).toMatch(/^settings-[a-f0-9]{4}$/);
  });

  it.each([
    ['empty name', { name: '' }],
    ['one character', { name: 'A' }],
    ['too long', { name: 'A'.repeat(61) }],
    ['missing name', {}],
  ])('returns 400 for %s', async (_label, body) => {
    const alice = await signUp(app, 'Alice');
    const res = await alice.agent.post('/api/v1/organizations').send(body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 401 when not logged in', async () => {
    const res = await request(app).post('/api/v1/organizations').send({ name: 'College Project' });
    expect(res.status).toBe(401);
  });

  it('saves nothing if adding the owner fails (transaction rollback)', async () => {
    const alice = await signUp(app, 'Alice');
    vi.spyOn(MembershipModel, 'create').mockRejectedValueOnce(new Error('database hiccup'));

    const res = await alice.agent.post('/api/v1/organizations').send({ name: 'College Project' });

    expect(res.status).toBe(500);
    expect(await OrganizationModel.countDocuments()).toBe(0); // no organization without an owner
    const user = await UserModel.findById(alice.id);
    expect(user?.lastOrganization).toBeNull();
  });
});

describe('GET /api/v1/organizations', () => {
  it('lists only my organizations, each with my role', async () => {
    const alice = await signUp(app, 'Alice');
    const bob = await signUp(app, 'Bob');
    const aliceOrg = await createOrg(alice.agent, 'Alice Team');
    const bobOrg = await createOrg(bob.agent, 'Bob Team');
    await createOrg(bob.agent, 'Bob Private');
    await addMember(bobOrg.id, alice.id, 'member');

    const res = await alice.agent.get('/api/v1/organizations');

    expect(res.status).toBe(200);
    const list = res.body.data.organizations.map((o: { name: string; role: string }) => [o.name, o.role]);
    expect(list).toEqual([
      ['Alice Team', 'owner'],
      ['Bob Team', 'member'],
    ]);
    expect(res.body.data.organizations[0].id).toBe(aliceOrg.id);
  });

  it('returns an empty list for a new user (frontend shows onboarding)', async () => {
    const alice = await signUp(app, 'Alice');
    const res = await alice.agent.get('/api/v1/organizations');
    expect(res.body.data.organizations).toEqual([]);

    const me = await alice.agent.get('/api/v1/auth/me');
    expect(me.body.data.user.lastOrganizationId).toBeNull();
  });
});

describe('GET /api/v1/organizations/:orgId', () => {
  it('returns the organization with my role', async () => {
    const alice = await signUp(app, 'Alice');
    const org = await createOrg(alice.agent, 'College Project');

    const res = await alice.agent.get(`/api/v1/organizations/${org.id}`);

    expect(res.status).toBe(200);
    expect(res.body.data.organization).toMatchObject({ id: org.id, name: 'College Project', role: 'owner' });
  });
});

describe('PATCH /api/v1/organizations/:orgId', () => {
  it('lets the owner rename it, and keeps the slug', async () => {
    const alice = await signUp(app, 'Alice');
    const org = await createOrg(alice.agent, 'College Project');

    const res = await alice.agent.patch(`/api/v1/organizations/${org.id}`).send({ name: 'Final Year Project' });

    expect(res.status).toBe(200);
    expect(res.body.data.organization).toMatchObject({ name: 'Final Year Project', slug: 'college-project' });
  });

  it('lets an admin rename it', async () => {
    const alice = await signUp(app, 'Alice');
    const bob = await signUp(app, 'Bob');
    const org = await createOrg(alice.agent, 'College Project');
    await addMember(org.id, bob.id, 'admin');

    const res = await bob.agent.patch(`/api/v1/organizations/${org.id}`).send({ name: 'Renamed by Admin' });
    expect(res.status).toBe(200);
  });

  it('returns 403 for a member, and changes nothing', async () => {
    const alice = await signUp(app, 'Alice');
    const bob = await signUp(app, 'Bob');
    const org = await createOrg(alice.agent, 'College Project');
    await addMember(org.id, bob.id, 'member');

    const res = await bob.agent.patch(`/api/v1/organizations/${org.id}`).send({ name: 'Hacked' });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect((await OrganizationModel.findById(org.id))?.name).toBe('College Project');
  });

  it('returns 400 for an invalid name', async () => {
    const alice = await signUp(app, 'Alice');
    const org = await createOrg(alice.agent, 'College Project');
    const res = await alice.agent.patch(`/api/v1/organizations/${org.id}`).send({ name: '' });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/v1/organizations/:orgId/switch', () => {
  it('changes the organization that opens after login', async () => {
    const alice = await signUp(app, 'Alice');
    const first = await createOrg(alice.agent, 'First Team');
    await createOrg(alice.agent, 'Second Team'); // creating makes Second the current one

    const res = await alice.agent.post(`/api/v1/organizations/${first.id}/switch`);

    expect(res.status).toBe(200);
    expect(res.body.data.organization.id).toBe(first.id);
    const me = await alice.agent.get('/api/v1/auth/me');
    expect(me.body.data.user.lastOrganizationId).toBe(first.id);
  });
});

describe('memberships', () => {
  it('cannot add the same user to an organization twice', async () => {
    const alice = await signUp(app, 'Alice');
    const org = await createOrg(alice.agent, 'College Project');
    await expect(addMember(org.id, alice.id, 'member')).rejects.toMatchObject({ code: 11000 });
  });

  it('/auth/me forgets an organization the user is no longer a member of', async () => {
    const alice = await signUp(app, 'Alice');
    const org = await createOrg(alice.agent, 'College Project');
    await MembershipModel.deleteOne({ organization: org.id, user: alice.id });

    const me = await alice.agent.get('/api/v1/auth/me');
    expect(me.body.data.user.lastOrganizationId).toBeNull();
  });
});
