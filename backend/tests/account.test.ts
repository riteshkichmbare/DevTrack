import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { CommentModel } from '../src/models/comment.model.js';
import { InvitationModel } from '../src/models/invitation.model.js';
import { MembershipModel } from '../src/models/membership.model.js';
import { NotificationModel } from '../src/models/notification.model.js';
import { OrganizationModel } from '../src/models/organization.model.js';
import { ProjectModel } from '../src/models/project.model.js';
import { TaskModel } from '../src/models/task.model.js';
import { UserModel } from '../src/models/user.model.js';
import { useTestDatabase } from './helpers/db.js';
import { addMember, createOrg, signUp } from './helpers/users.js';

const app = createApp();
useTestDatabase('account');

type Agent = ReturnType<typeof request.agent>;

const deleteAccount = (agent: Agent, body: Record<string, unknown>) => agent.delete('/api/v1/auth/me').send(body);

async function createProject(agent: Agent, orgId: string, name: string, memberIds: string[] = []) {
  const res = await agent.post(`/api/v1/organizations/${orgId}/projects`).send({ name, memberIds });
  expect(res.status).toBe(201);
  return res.body.data.project as { id: string };
}

async function createTask(agent: Agent, orgId: string, projectId: string, body: Record<string, unknown>) {
  const res = await agent.post(`/api/v1/organizations/${orgId}/projects/${projectId}/tasks`).send(body);
  expect(res.status).toBe(201);
  return res.body.data.task as { id: string };
}

describe('DELETE /api/v1/auth/me', () => {
  it('requires login', async () => {
    const res = await request(app).delete('/api/v1/auth/me').send({ email: 'x@example.com', password: 'x' });
    expect(res.status).toBe(401);
  });

  it('asks for the account email as confirmation', async () => {
    const alice = await signUp(app, 'Alice');

    const res = await deleteAccount(alice.agent, { email: 'someone@example.com', password: 'Secret123' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details[0].path).toEqual(['email']);
    expect(await UserModel.exists({ _id: alice.id })).toBeTruthy();
  });

  it('accepts the email in any letter case', async () => {
    const alice = await signUp(app, 'Alice');
    const res = await deleteAccount(alice.agent, { email: '  ALICE@Example.com ', password: 'Secret123' });
    expect(res.status).toBe(200);
  });

  it('needs the right password when the account has one', async () => {
    const alice = await signUp(app, 'Alice');

    const missing = await deleteAccount(alice.agent, { email: alice.email });
    expect(missing.status).toBe(400);
    expect(missing.body.error.details[0]).toMatchObject({ path: ['password'], message: 'Enter your password to confirm' });

    const wrong = await deleteAccount(alice.agent, { email: alice.email, password: 'Wrong1234' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.details[0]).toMatchObject({ path: ['password'], message: 'Incorrect password' });

    expect(await UserModel.exists({ _id: alice.id })).toBeTruthy();
  });

  it('lets a Google-only account (no password) delete with just the email', async () => {
    const alice = await signUp(app, 'Alice');
    await UserModel.updateOne({ _id: alice.id }, { $unset: { passwordHash: 1 } });

    const res = await deleteAccount(alice.agent, { email: alice.email });

    expect(res.status).toBe(200);
    expect(await UserModel.exists({ _id: alice.id })).toBeNull();
  });

  it('deletes the user, logs them out, and the old session stops working', async () => {
    const alice = await signUp(app, 'Alice');

    const res = await deleteAccount(alice.agent, { email: alice.email, password: 'Secret123' });

    expect(res.status).toBe(200);
    const cookies = (res.headers['set-cookie'] as unknown as string[]).join(';');
    expect(cookies).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect(await UserModel.exists({ _id: alice.id })).toBeNull();
    expect((await alice.agent.get('/api/v1/auth/me')).status).toBe(401);
    // The email is free again.
    expect((await request(app).post('/api/v1/auth/register').send({ name: 'Alice', email: alice.email, password: 'Secret123' })).status).toBe(201);
  });

  it('deletes organizations where they are the only member, with everything inside', async () => {
    const alice = await signUp(app, 'Alice');
    const org = await createOrg(alice.agent, 'Solo');
    const project = await createProject(alice.agent, org.id, 'Side project');
    const task = await createTask(alice.agent, org.id, project.id, { title: 'Ship it' });
    expect((await alice.agent.post(`/api/v1/organizations/${org.id}/tasks/${task.id}/comments`).send({ body: 'Note to self' })).status).toBe(201);
    expect((await alice.agent.post(`/api/v1/organizations/${org.id}/invitations`).send({ email: 'friend@example.com', role: 'developer' })).status).toBe(201);
    expect(await CommentModel.countDocuments({ organization: org.id })).toBe(1);

    const res = await deleteAccount(alice.agent, { email: alice.email, password: 'Secret123' });

    expect(res.status).toBe(200);
    expect(await OrganizationModel.exists({ _id: org.id })).toBeNull();
    expect(await ProjectModel.countDocuments({ organization: org.id })).toBe(0);
    expect(await TaskModel.countDocuments({ organization: org.id })).toBe(0);
    expect(await CommentModel.countDocuments({ organization: org.id })).toBe(0);
    expect(await InvitationModel.countDocuments({ organization: org.id })).toBe(0);
    expect(await MembershipModel.countDocuments({ organization: org.id })).toBe(0);
  });

  it('refuses while they are the only owner of an organization with other members, and changes nothing', async () => {
    const alice = await signUp(app, 'Alice');
    const bob = await signUp(app, 'Bob');
    const acme = await createOrg(alice.agent, 'Acme');
    const solo = await createOrg(alice.agent, 'Solo');
    await addMember(acme.id, bob.id, 'developer');

    const res = await deleteAccount(alice.agent, { email: alice.email, password: 'Secret123' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('OWNS_ORGANIZATIONS');
    expect(res.body.error.message).toContain('Acme');
    expect(res.body.error.details.organizations).toEqual([{ id: acme.id, name: 'Acme' }]);
    // Nothing was deleted, not even the organization she could have deleted alone.
    expect(await UserModel.exists({ _id: alice.id })).toBeTruthy();
    expect(await OrganizationModel.exists({ _id: solo.id })).toBeTruthy();
    expect(await MembershipModel.countDocuments({ user: alice.id })).toBe(2);
  });

  it('leaves shared organizations: off projects, tasks unassigned, comments kept as "Former member"', async () => {
    const alice = await signUp(app, 'Alice');
    const bob = await signUp(app, 'Bob');
    const org = await createOrg(alice.agent, 'Acme');
    await addMember(org.id, bob.id, 'developer');
    const project = await createProject(alice.agent, org.id, 'Website', [bob.id]);
    const task = await createTask(alice.agent, org.id, project.id, { title: 'Hero section', assigneeId: bob.id });
    expect((await bob.agent.post(`/api/v1/organizations/${org.id}/tasks/${task.id}/comments`).send({ body: 'On it' })).status).toBe(201);

    const res = await deleteAccount(bob.agent, { email: bob.email, password: 'Secret123' });

    expect(res.status).toBe(200);
    expect(await OrganizationModel.exists({ _id: org.id })).toBeTruthy();
    expect(await MembershipModel.exists({ organization: org.id, user: bob.id })).toBeNull();
    expect((await ProjectModel.findById(project.id))!.members.map((m) => String(m.user))).not.toContain(bob.id);
    expect((await TaskModel.findById(task.id))!.assignee).toBeNull();

    const details = await alice.agent.get(`/api/v1/organizations/${org.id}/tasks/${task.id}`);
    expect(details.status).toBe(200);
    expect(details.body.data.comments[0]).toMatchObject({ body: 'On it' });
    expect(details.body.data.comments[0].author.name).toBe('Former member');
  });

  it("deletes their own notifications and a deleted organization's, keeping others' inboxes", async () => {
    const alice = await signUp(app, 'Alice');
    const bob = await signUp(app, 'Bob');
    const solo = await createOrg(alice.agent, 'Solo');
    const shared = await createOrg(bob.agent, 'Shared');
    await addMember(shared.id, alice.id, 'developer');
    const note = (user: string, organization: string) =>
      NotificationModel.create({ user, organization, type: 'announcement', data: { actorName: 'Alice' } });
    await note(alice.id, shared.id); // her inbox
    await note(alice.id, solo.id); // her inbox, in the organization that is deleted
    await note(bob.id, shared.id); // Bob's inbox: something Alice did

    const res = await deleteAccount(alice.agent, { email: alice.email, password: 'Secret123' });

    expect(res.status).toBe(200);
    expect(await NotificationModel.countDocuments({ user: alice.id })).toBe(0);
    expect(await NotificationModel.countDocuments({ organization: solo.id })).toBe(0);
    expect(await NotificationModel.countDocuments({ user: bob.id })).toBe(1);
  });

  it('lets an owner go when another owner remains', async () => {
    const alice = await signUp(app, 'Alice');
    const bob = await signUp(app, 'Bob');
    const org = await createOrg(alice.agent, 'Acme');
    await addMember(org.id, bob.id, 'owner');

    const res = await deleteAccount(alice.agent, { email: alice.email, password: 'Secret123' });

    expect(res.status).toBe(200);
    expect(await OrganizationModel.exists({ _id: org.id })).toBeTruthy();
    expect(await MembershipModel.find({ organization: org.id }).then((ms) => ms.map((m) => String(m.user)))).toEqual([bob.id]);
  });
});
