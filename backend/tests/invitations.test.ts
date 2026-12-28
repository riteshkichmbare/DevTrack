import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { InvitationModel } from '../src/models/invitation.model.js';
import { MembershipModel } from '../src/models/membership.model.js';
import { mailer } from '../src/utils/mailer.js';
import { useTestDatabase } from './helpers/db.js';
import { addMember, createOrg, signUp } from './helpers/users.js';
import request from 'supertest';

const app = createApp();
useTestDatabase('invitations');

afterEach(() => {
  vi.restoreAllMocks();
});

type Agent = ReturnType<typeof request.agent>;

/** Sends an invitation and returns the response plus the token from the emailed link. */
async function invite(agent: Agent, orgId: string, email: string, role = 'developer') {
  const send = vi.spyOn(mailer, 'send').mockResolvedValue();
  const res = await agent.post(`/api/v1/organizations/${orgId}/invitations`).send({ email, role });
  const text = send.mock.calls.at(-1)?.[0].text ?? '';
  const token = /\/invite\/([a-f0-9]{64})/.exec(text)?.[1];
  send.mockRestore();
  return { res, token };
}

describe('POST /organizations/:orgId/invitations', () => {
  it('lets an owner invite by email, emails a link and stores only a hash of the token', async () => {
    const alice = await signUp(app, 'Alice');
    const org = await createOrg(alice.agent, 'Acme');
    const send = vi.spyOn(mailer, 'send').mockResolvedValue();

    const res = await alice.agent
      .post(`/api/v1/organizations/${org.id}/invitations`)
      .send({ email: '  Bob@Example.com ', role: 'project_manager' });

    expect(res.status).toBe(201);
    expect(res.body.data.invitation).toMatchObject({
      email: 'bob@example.com',
      role: 'project_manager',
      status: 'pending',
      invitedBy: { id: alice.id, name: 'Alice' },
    });
    expect(res.body.data.invitation.token).toBeUndefined();

    expect(send).toHaveBeenCalledOnce();
    const email = send.mock.calls[0]![0];
    expect(email.to).toBe('bob@example.com');
    expect(email.subject).toContain('Acme');
    const token = /\/invite\/([a-f0-9]{64})/.exec(email.text)![1]!;

    const stored = await InvitationModel.findOne({ email: 'bob@example.com' }).select('+tokenHash');
    expect(stored!.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(stored!.tokenHash).not.toBe(token);
  });

  it('lets an admin invite', async () => {
    const alice = await signUp(app, 'Alice');
    const carol = await signUp(app, 'Carol');
    const org = await createOrg(alice.agent, 'Acme');
    await addMember(org.id, carol.id, 'admin');

    const { res } = await invite(carol.agent, org.id, 'bob@example.com', 'admin');
    expect(res.status).toBe(201);
  });

  it.each(['project_manager', 'developer'] as const)('refuses a %s with 403', async (role) => {
    const alice = await signUp(app, 'Alice');
    const dave = await signUp(app, 'Dave');
    const org = await createOrg(alice.agent, 'Acme');
    await addMember(org.id, dave.id, role);

    const { res } = await invite(dave.agent, org.id, 'bob@example.com');
    expect(res.status).toBe(403);
  });

  it('cannot invite someone as owner', async () => {
    const alice = await signUp(app, 'Alice');
    const org = await createOrg(alice.agent, 'Acme');

    const { res } = await invite(alice.agent, org.id, 'bob@example.com', 'owner');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects an invalid email', async () => {
    const alice = await signUp(app, 'Alice');
    const org = await createOrg(alice.agent, 'Acme');

    const { res } = await invite(alice.agent, org.id, 'not-an-email');
    expect(res.status).toBe(400);
  });

  it('returns 409 when the person is already a member', async () => {
    const alice = await signUp(app, 'Alice');
    const bob = await signUp(app, 'Bob');
    const org = await createOrg(alice.agent, 'Acme');
    await addMember(org.id, bob.id, 'developer');

    const { res } = await invite(alice.agent, org.id, 'BOB@example.com');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ALREADY_MEMBER');
  });

  it('sending again replaces the earlier invitation, whose link stops working', async () => {
    const alice = await signUp(app, 'Alice');
    const org = await createOrg(alice.agent, 'Acme');

    const first = await invite(alice.agent, org.id, 'bob@example.com');
    const second = await invite(alice.agent, org.id, 'bob@example.com', 'admin');
    expect(second.res.status).toBe(201);

    const list = await alice.agent.get(`/api/v1/organizations/${org.id}/invitations`);
    expect(list.body.data.invitations).toHaveLength(1);
    expect(list.body.data.invitations[0].role).toBe('admin');

    const old = await request(app).get(`/api/v1/invitations/${first.token}`);
    expect(old.status).toBe(410);
    expect(old.body.error.code).toBe('INVITATION_REVOKED');
    expect((await request(app).get(`/api/v1/invitations/${second.token}`)).status).toBe(200);
  });
});

describe('GET and DELETE /organizations/:orgId/invitations', () => {
  it('lists only pending invitations, newest first', async () => {
    const alice = await signUp(app, 'Alice');
    const org = await createOrg(alice.agent, 'Acme');
    await invite(alice.agent, org.id, 'one@example.com');
    await invite(alice.agent, org.id, 'two@example.com');
    const third = await invite(alice.agent, org.id, 'three@example.com');
    await alice.agent.delete(`/api/v1/organizations/${org.id}/invitations/${third.res.body.data.invitation.id}`);

    const res = await alice.agent.get(`/api/v1/organizations/${org.id}/invitations`);

    expect(res.status).toBe(200);
    expect(res.body.data.invitations.map((i: { email: string }) => i.email)).toEqual([
      'two@example.com',
      'one@example.com',
    ]);
  });

  it('is hidden from developers', async () => {
    const alice = await signUp(app, 'Alice');
    const dave = await signUp(app, 'Dave');
    const org = await createOrg(alice.agent, 'Acme');
    await addMember(org.id, dave.id, 'developer');

    expect((await dave.agent.get(`/api/v1/organizations/${org.id}/invitations`)).status).toBe(403);
  });

  it('revoking makes the link stop working', async () => {
    const alice = await signUp(app, 'Alice');
    const org = await createOrg(alice.agent, 'Acme');
    const { res, token } = await invite(alice.agent, org.id, 'bob@example.com');

    const revoke = await alice.agent.delete(`/api/v1/organizations/${org.id}/invitations/${res.body.data.invitation.id}`);
    expect(revoke.status).toBe(200);
    expect(revoke.body.data.invitation.status).toBe('revoked');

    const preview = await request(app).get(`/api/v1/invitations/${token}`);
    expect(preview.status).toBe(410);
    expect(preview.body.error.code).toBe('INVITATION_REVOKED');

    // Revoking twice: there is no pending invitation any more.
    expect(
      (await alice.agent.delete(`/api/v1/organizations/${org.id}/invitations/${res.body.data.invitation.id}`)).status,
    ).toBe(404);
  });
});

describe('GET /invitations/:token', () => {
  it('shows the organization, role and inviter without logging in', async () => {
    const alice = await signUp(app, 'Alice');
    const org = await createOrg(alice.agent, 'Acme');
    const { token } = await invite(alice.agent, org.id, 'bob@example.com', 'project_manager');

    const res = await request(app).get(`/api/v1/invitations/${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.invitation).toMatchObject({
      email: 'bob@example.com',
      role: 'project_manager',
      organization: { id: org.id, name: 'Acme' },
      invitedBy: { name: 'Alice' },
    });
  });

  it.each(['nonsense', 'a'.repeat(64)])('returns 404 for an unknown link (%s)', async (token) => {
    const res = await request(app).get(`/api/v1/invitations/${token}`);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('INVITATION_NOT_FOUND');
  });

  it('returns 410 for an expired link', async () => {
    const alice = await signUp(app, 'Alice');
    const org = await createOrg(alice.agent, 'Acme');
    const { token } = await invite(alice.agent, org.id, 'bob@example.com');
    await InvitationModel.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });

    const res = await request(app).get(`/api/v1/invitations/${token}`);
    expect(res.status).toBe(410);
    expect(res.body.error.code).toBe('INVITATION_EXPIRED');
  });
});

describe('POST /invitations/:token/accept and /decline', () => {
  it('accepting joins the organization with the invited role and makes it the current one', async () => {
    const alice = await signUp(app, 'Alice');
    const org = await createOrg(alice.agent, 'Acme');
    const { token } = await invite(alice.agent, org.id, 'bob@example.com', 'project_manager');
    const bob = await signUp(app, 'Bob');

    const res = await bob.agent.post(`/api/v1/invitations/${token}/accept`);

    expect(res.status).toBe(200);
    expect(res.body.data.organization).toMatchObject({ id: org.id, name: 'Acme', role: 'project_manager' });
    const orgs = await bob.agent.get('/api/v1/organizations');
    expect(orgs.body.data.organizations.map((o: { id: string }) => o.id)).toEqual([org.id]);
    const me = await bob.agent.get('/api/v1/auth/me');
    expect(me.body.data.user.lastOrganizationId).toBe(org.id);

    // The invitation is used up, and no longer pending.
    const again = await bob.agent.post(`/api/v1/invitations/${token}/accept`);
    expect(again.status).toBe(410);
    expect(again.body.error.code).toBe('INVITATION_USED');
    const list = await alice.agent.get(`/api/v1/organizations/${org.id}/invitations`);
    expect(list.body.data.invitations).toHaveLength(0);
  });

  it('requires logging in', async () => {
    const alice = await signUp(app, 'Alice');
    const org = await createOrg(alice.agent, 'Acme');
    const { token } = await invite(alice.agent, org.id, 'bob@example.com');

    expect((await request(app).post(`/api/v1/invitations/${token}/accept`)).status).toBe(401);
  });

  it('refuses a user whose email is not the invited one', async () => {
    const alice = await signUp(app, 'Alice');
    const org = await createOrg(alice.agent, 'Acme');
    const { token } = await invite(alice.agent, org.id, 'bob@example.com');
    const mallory = await signUp(app, 'Mallory');

    const res = await mallory.agent.post(`/api/v1/invitations/${token}/accept`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('EMAIL_MISMATCH');
    expect(await MembershipModel.exists({ organization: org.id, user: mallory.id })).toBeNull();

    expect((await mallory.agent.post(`/api/v1/invitations/${token}/decline`)).status).toBe(403);
  });

  it('refuses an expired invitation', async () => {
    const alice = await signUp(app, 'Alice');
    const org = await createOrg(alice.agent, 'Acme');
    const { token } = await invite(alice.agent, org.id, 'bob@example.com');
    const bob = await signUp(app, 'Bob');
    await InvitationModel.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });

    const res = await bob.agent.post(`/api/v1/invitations/${token}/accept`);
    expect(res.status).toBe(410);
    expect(res.body.error.code).toBe('INVITATION_EXPIRED');
    expect(await MembershipModel.exists({ organization: org.id, user: bob.id })).toBeNull();
  });

  it('two accepts at the same moment create one membership', async () => {
    const alice = await signUp(app, 'Alice');
    const org = await createOrg(alice.agent, 'Acme');
    const { token } = await invite(alice.agent, org.id, 'bob@example.com');
    const bob = await signUp(app, 'Bob');

    const results = await Promise.all([
      bob.agent.post(`/api/v1/invitations/${token}/accept`),
      bob.agent.post(`/api/v1/invitations/${token}/accept`),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 410]);
    expect(await MembershipModel.countDocuments({ organization: org.id, user: bob.id })).toBe(1);
  });

  it('declining does not join, and the link cannot be used afterwards', async () => {
    const alice = await signUp(app, 'Alice');
    const org = await createOrg(alice.agent, 'Acme');
    const { token } = await invite(alice.agent, org.id, 'bob@example.com');
    const bob = await signUp(app, 'Bob');

    const res = await bob.agent.post(`/api/v1/invitations/${token}/decline`);
    expect(res.status).toBe(200);
    expect(res.body.data.invitation.status).toBe('declined');
    expect(await MembershipModel.exists({ organization: org.id, user: bob.id })).toBeNull();

    expect((await bob.agent.post(`/api/v1/invitations/${token}/accept`)).status).toBe(410);
  });
});

describe('isolation between organizations', () => {
  it("an admin of one organization cannot see or revoke another's invitations", async () => {
    const alice = await signUp(app, 'Alice');
    const eve = await signUp(app, 'Eve');
    const acme = await createOrg(alice.agent, 'Acme');
    const evil = await createOrg(eve.agent, 'Evil Corp');
    const { res } = await invite(alice.agent, acme.id, 'bob@example.com');
    const invitationId = res.body.data.invitation.id;

    expect((await eve.agent.get(`/api/v1/organizations/${acme.id}/invitations`)).status).toBe(404);
    expect((await eve.agent.delete(`/api/v1/organizations/${acme.id}/invitations/${invitationId}`)).status).toBe(404);
    // Using her own organization's URL with Acme's invitation id does not work either.
    expect((await eve.agent.delete(`/api/v1/organizations/${evil.id}/invitations/${invitationId}`)).status).toBe(404);
    expect((await eve.agent.post(`/api/v1/organizations/${acme.id}/invitations`).send({ email: 'x@example.com', role: 'developer' })).status).toBe(404);

    const list = await alice.agent.get(`/api/v1/organizations/${acme.id}/invitations`);
    expect(list.body.data.invitations).toHaveLength(1);
  });
});
