import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { MembershipModel } from '../src/models/membership.model.js';
import { UserModel } from '../src/models/user.model.js';
import { useTestDatabase } from './helpers/db.js';
import { addMember, createOrg, signUp } from './helpers/users.js';

const app = createApp();
useTestDatabase('members');

/** An organization owned by Alice, with an admin (Carol), a project manager (Pat) and a developer (Dave). */
async function setUp() {
  const alice = await signUp(app, 'Alice');
  const carol = await signUp(app, 'Carol');
  const pat = await signUp(app, 'Pat');
  const dave = await signUp(app, 'Dave');
  const org = await createOrg(alice.agent, 'Acme');
  await addMember(org.id, carol.id, 'admin');
  await addMember(org.id, pat.id, 'project_manager');
  await addMember(org.id, dave.id, 'developer');
  const url = (userId: string) => `/api/v1/organizations/${org.id}/members/${userId}`;
  return { alice, carol, pat, dave, org, url };
}

async function roleOf(orgId: string, userId: string) {
  return (await MembershipModel.findOne({ organization: orgId, user: userId }))?.role ?? null;
}

describe('PATCH /organizations/:orgId/members/:userId', () => {
  it('lets an owner change a role and returns the member', async () => {
    const { alice, dave, org, url } = await setUp();

    const res = await alice.agent.patch(url(dave.id)).send({ role: 'project_manager' });

    expect(res.status).toBe(200);
    expect(res.body.data.member).toMatchObject({ userId: dave.id, name: 'Dave', role: 'project_manager' });
    expect(await roleOf(org.id, dave.id)).toBe('project_manager');
  });

  it('lets an admin change a non-owner role, including to admin', async () => {
    const { carol, dave, org, url } = await setUp();

    expect((await carol.agent.patch(url(dave.id)).send({ role: 'admin' })).status).toBe(200);
    expect(await roleOf(org.id, dave.id)).toBe('admin');
  });

  it.each(['pat', 'dave'] as const)('refuses a %s (below admin) with 403', async (who) => {
    const ctx = await setUp();

    const res = await ctx[who].agent.patch(ctx.url(ctx.carol.id)).send({ role: 'developer' });
    expect(res.status).toBe(403);
    expect(await roleOf(ctx.org.id, ctx.carol.id)).toBe('admin');
  });

  it('only an owner can make someone an owner', async () => {
    const { alice, carol, dave, org, url } = await setUp();

    const byAdmin = await carol.agent.patch(url(dave.id)).send({ role: 'owner' });
    expect(byAdmin.status).toBe(403);
    expect(byAdmin.body.error.message).toBe('Only an owner can make someone an owner');
    // Not even herself.
    expect((await carol.agent.patch(url(carol.id)).send({ role: 'owner' })).status).toBe(403);

    expect((await alice.agent.patch(url(dave.id)).send({ role: 'owner' })).status).toBe(200);
    expect(await roleOf(org.id, dave.id)).toBe('owner');
  });

  it("an admin cannot change an owner's role", async () => {
    const { alice, carol, org, url } = await setUp();

    expect((await carol.agent.patch(url(alice.id)).send({ role: 'developer' })).status).toBe(403);
    expect(await roleOf(org.id, alice.id)).toBe('owner');
  });

  it('the last owner cannot be demoted, not even by themself', async () => {
    const { alice, org, url } = await setUp();

    const res = await alice.agent.patch(url(alice.id)).send({ role: 'admin' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('LAST_OWNER');
    expect(await roleOf(org.id, alice.id)).toBe('owner');
  });

  it('an owner can step down once there is another owner', async () => {
    const { alice, carol, org, url } = await setUp();
    await alice.agent.patch(url(carol.id)).send({ role: 'owner' });

    expect((await alice.agent.patch(url(alice.id)).send({ role: 'admin' })).status).toBe(200);
    expect(await roleOf(org.id, alice.id)).toBe('admin');
    expect(await roleOf(org.id, carol.id)).toBe('owner');
  });

  it('rejects an unknown role and an unknown member', async () => {
    const { alice, dave, url } = await setUp();

    expect((await alice.agent.patch(url(dave.id)).send({ role: 'king' })).status).toBe(400);
    expect((await alice.agent.patch(url('0123456789abcdef01234567')).send({ role: 'developer' })).status).toBe(404);
    expect((await alice.agent.patch(url('nope')).send({ role: 'developer' })).status).toBe(404);
  });
});

describe('DELETE /organizations/:orgId/members/:userId', () => {
  it('lets an admin remove a member, who then loses access', async () => {
    const { carol, dave, org, url } = await setUp();

    const res = await carol.agent.delete(url(dave.id));

    expect(res.status).toBe(200);
    expect(res.body.data.userId).toBe(dave.id);
    expect(await roleOf(org.id, dave.id)).toBeNull();
    expect((await dave.agent.get(`/api/v1/organizations/${org.id}`)).status).toBe(404);
  });

  it('refuses members below admin removing others', async () => {
    const { pat, dave, org, url } = await setUp();

    expect((await pat.agent.delete(url(dave.id))).status).toBe(403);
    expect(await roleOf(org.id, dave.id)).toBe('developer');
  });

  it('an admin cannot remove an owner', async () => {
    const { alice, carol, org, url } = await setUp();

    expect((await carol.agent.delete(url(alice.id))).status).toBe(403);
    expect(await roleOf(org.id, alice.id)).toBe('owner');
  });

  it('any member can leave, and their "current organization" is cleared', async () => {
    const { dave, org, url } = await setUp();
    await dave.agent.post(`/api/v1/organizations/${org.id}/switch`);

    expect((await dave.agent.delete(url(dave.id))).status).toBe(200);
    expect(await roleOf(org.id, dave.id)).toBeNull();
    const user = await UserModel.findById(dave.id);
    expect(user!.lastOrganization).toBeNull();
  });

  it('the last owner cannot leave or be removed', async () => {
    const { alice, org, url } = await setUp();

    const res = await alice.agent.delete(url(alice.id));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('LAST_OWNER');
    expect(res.body.error.message).toMatch(/before you leave/);
    expect(await roleOf(org.id, alice.id)).toBe('owner');
  });

  it('an owner can remove another owner, and leave once someone else owns it', async () => {
    const { alice, carol, org, url } = await setUp();
    await alice.agent.patch(url(carol.id)).send({ role: 'owner' });

    expect((await carol.agent.delete(url(alice.id))).status).toBe(200);
    expect(await roleOf(org.id, alice.id)).toBeNull();
    expect((await carol.agent.delete(url(carol.id))).status).toBe(409); // now the only owner
  });

  it('takes a removed member off the organization\'s projects and clears them as lead', async () => {
    const { alice, pat, dave, org, url } = await setUp();
    const created = await alice.agent
      .post(`/api/v1/organizations/${org.id}/projects`)
      .send({ name: 'Website', leadId: pat.id, memberIds: [dave.id] });
    expect(created.status).toBe(201);
    const projectId = created.body.data.project.id;

    expect((await alice.agent.delete(url(pat.id))).status).toBe(200);

    const project = (await alice.agent.get(`/api/v1/organizations/${org.id}/projects/${projectId}`)).body.data.project;
    expect(project.lead).toBeNull();
    expect(project.members.map((m: { userId: string }) => m.userId).sort()).toEqual([alice.id, dave.id].sort());
  });
});

describe('isolation between organizations', () => {
  it("an owner of one organization cannot change or remove another organization's members", async () => {
    const { dave, org, url } = await setUp();
    const eve = await signUp(app, 'Eve');
    const evil = await createOrg(eve.agent, 'Evil Corp');

    expect((await eve.agent.get(`/api/v1/organizations/${org.id}/members`)).status).toBe(404);
    expect((await eve.agent.patch(url(dave.id)).send({ role: 'owner' })).status).toBe(404);
    expect((await eve.agent.delete(url(dave.id))).status).toBe(404);
    // Dave is not in Evil Corp, so its URL does not reach him either.
    expect((await eve.agent.delete(`/api/v1/organizations/${evil.id}/members/${dave.id}`)).status).toBe(404);

    expect(await roleOf(org.id, dave.id)).toBe('developer');
  });
});
