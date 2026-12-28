/**
 * Data isolation: one organization must never be able to see or change another's data.
 *
 * Alice owns "Org A". Bob owns "Org B". Bob attacks Org A in every way the API allows.
 * Outsiders must get the SAME 404 as for an organization that does not exist at all,
 * so they cannot even learn whether Org A exists.
 *
 * Every organization-owned resource (projects, tasks, comments) is checked here.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { OrganizationModel } from '../src/models/organization.model.js';
import { CommentModel } from '../src/models/comment.model.js';
import { ProjectModel } from '../src/models/project.model.js';
import { TaskModel } from '../src/models/task.model.js';
import { UserModel } from '../src/models/user.model.js';
import { useTestDatabase } from './helpers/db.js';
import { createOrg, signUp } from './helpers/users.js';

const app = createApp();
useTestDatabase('isolation');

let alice: { agent: ReturnType<typeof request.agent>; id: string };
let bob: { agent: ReturnType<typeof request.agent>; id: string };
let orgA: { id: string };
let orgB: { id: string };

beforeEach(async () => {
  alice = await signUp(app, 'Alice');
  bob = await signUp(app, 'Bob');
  orgA = await createOrg(alice.agent, 'Org A');
  orgB = await createOrg(bob.agent, 'Org B');
});

describe('Bob (Org B) against Org A', () => {
  it('cannot read Org A', async () => {
    const res = await bob.agent.get(`/api/v1/organizations/${orgA.id}`);
    expect(res.status).toBe(404);
  });

  it('cannot rename Org A, and the name stays unchanged', async () => {
    const res = await bob.agent.patch(`/api/v1/organizations/${orgA.id}`).send({ name: 'Hacked' });
    expect(res.status).toBe(404);
    expect((await OrganizationModel.findById(orgA.id))?.name).toBe('Org A');
  });

  it('cannot switch into Org A, and his current organization stays the same', async () => {
    const res = await bob.agent.post(`/api/v1/organizations/${orgA.id}/switch`);
    expect(res.status).toBe(404);
    expect(String((await UserModel.findById(bob.id))?.lastOrganization)).toBe(orgB.id);
  });

  it('does not see Org A in his list', async () => {
    const res = await bob.agent.get('/api/v1/organizations');
    const ids = res.body.data.organizations.map((o: { id: string }) => o.id);
    expect(ids).toEqual([orgB.id]);
  });
});

describe('probing for organizations', () => {
  it('an invalid id gives 404, not a server error', async () => {
    const res = await bob.agent.get('/api/v1/organizations/not-a-real-id');
    expect(res.status).toBe(404);
  });

  it('"exists but not yours" looks exactly like "does not exist"', async () => {
    const notMine = await bob.agent.get(`/api/v1/organizations/${orgA.id}`);
    const missing = await bob.agent.get(`/api/v1/organizations/${new mongoose.Types.ObjectId().toString()}`);

    expect(notMine.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(notMine.body).toEqual(missing.body);
  });

  it('a logged-out visitor gets 401 for any organization', async () => {
    const res = await (await import('supertest')).default(app).get(`/api/v1/organizations/${orgA.id}`);
    expect(res.status).toBe(401);
  });
});

describe('members list isolation', () => {
  it('Bob cannot list the members of Org A', async () => {
    const res = await bob.agent.get(`/api/v1/organizations/${orgA.id}/members`);
    expect(res.status).toBe(404);
  });
});

describe('projects isolation', () => {
  async function aliceProject() {
    const res = await alice.agent.post(`/api/v1/organizations/${orgA.id}/projects`).send({ name: 'Secret Project', key: 'SEC' });
    return res.body.data.project as { id: string };
  }

  it('Bob cannot list Org A projects', async () => {
    const res = await bob.agent.get(`/api/v1/organizations/${orgA.id}/projects`);
    expect(res.status).toBe(404);
  });

  it("Bob cannot reach an Org A project through HIS OWN organization's URL", async () => {
    const project = await aliceProject();
    const base = `/api/v1/organizations/${orgB.id}/projects/${project.id}`;

    expect((await bob.agent.get(base)).status).toBe(404);
    expect((await bob.agent.patch(base).send({ name: 'Hacked' })).status).toBe(404);
    expect((await bob.agent.post(`${base}/archive`)).status).toBe(404);
    expect((await bob.agent.post(`${base}/members`).send({ userId: bob.id })).status).toBe(404);
    expect((await bob.agent.delete(base)).status).toBe(404);

    const stored = await ProjectModel.findById(project.id);
    expect(stored).toMatchObject({ name: 'Secret Project', status: 'active' });
    expect(stored!.members.some((m) => String(m.user) === bob.id)).toBe(false);
  });

  it('Alice cannot add Bob (not in Org A) to her project', async () => {
    const project = await aliceProject();
    const res = await alice.agent.post(`/api/v1/organizations/${orgA.id}/projects/${project.id}/members`).send({ userId: bob.id });
    expect(res.status).toBe(400);
  });

  it('an "organization" field in the body is ignored: the project lands in the URL organization', async () => {
    const res = await bob.agent.post(`/api/v1/organizations/${orgB.id}/projects`).send({ name: 'Sneaky', organization: orgA.id });
    expect(res.status).toBe(201);
    expect(res.body.data.project.organizationId).toBe(orgB.id);
    expect(await ProjectModel.countDocuments({ organization: orgA.id })).toBe(0);
  });

  it('two organizations may use the same key', async () => {
    await aliceProject();
    const res = await bob.agent.post(`/api/v1/organizations/${orgB.id}/projects`).send({ name: 'Also SEC', key: 'SEC' });
    expect(res.status).toBe(201);
  });

  it('Org B never sees Org A projects in its list', async () => {
    await aliceProject();
    await bob.agent.post(`/api/v1/organizations/${orgB.id}/projects`).send({ name: 'Bob Project' });
    const res = await bob.agent.get(`/api/v1/organizations/${orgB.id}/projects`);
    expect(res.body.data.projects.map((p: { name: string }) => p.name)).toEqual(['Bob Project']);
  });
});

describe('tasks and comments isolation', () => {
  /** Org A: project SEC with task SEC-1 and a comment. Org B: Bob's own project BOB with task BOB-1. */
  async function setUp() {
    const a = `/api/v1/organizations/${orgA.id}`;
    const secret = (await alice.agent.post(`${a}/projects`).send({ name: 'Secret Project', key: 'SEC' })).body.data.project;
    const task = (await alice.agent.post(`${a}/projects/${secret.id}/tasks`).send({ title: 'Secret task' })).body.data.task;
    const comment = (await alice.agent.post(`${a}/tasks/${task.id}/comments`).send({ body: 'Secret comment' })).body.data
      .comment;

    const b = `/api/v1/organizations/${orgB.id}`;
    const own = (await bob.agent.post(`${b}/projects`).send({ name: 'Bob Project', key: 'BOB' })).body.data.project;
    const ownTask = (await bob.agent.post(`${b}/projects/${own.id}/tasks`).send({ title: 'Mine' })).body.data.task;
    return { a, b, secret, task, comment, own, ownTask };
  }

  it('Bob cannot reach Org A tasks through Org A URLs', async () => {
    const { a, secret, task } = await setUp();

    expect((await bob.agent.get(`${a}/projects/${secret.id}/tasks`)).status).toBe(404);
    expect((await bob.agent.get(`${a}/tasks/${task.id}`)).status).toBe(404);
    expect((await bob.agent.get(`${a}/tasks/summary`)).status).toBe(404);
    expect((await bob.agent.get(`${a}/tasks/by-key/SEC-1`)).status).toBe(404);
  });

  it("Bob cannot reach Org A tasks or comments through HIS OWN organization's URL", async () => {
    const { b, secret, task, comment } = await setUp();

    const attempts = [
      bob.agent.get(`${b}/projects/${secret.id}/tasks`),
      bob.agent.post(`${b}/projects/${secret.id}/tasks`).send({ title: 'Planted' }),
      bob.agent.get(`${b}/tasks/${task.id}`),
      bob.agent.patch(`${b}/tasks/${task.id}`).send({ title: 'Hacked', status: 'completed' }),
      bob.agent.post(`${b}/tasks/${task.id}/move`).send({ status: 'completed' }),
      bob.agent.delete(`${b}/tasks/${task.id}`),
      bob.agent.get(`${b}/tasks/${task.id}/comments`),
      bob.agent.post(`${b}/tasks/${task.id}/comments`).send({ body: 'Planted' }),
      bob.agent.delete(`${b}/tasks/${task.id}/comments/${comment.id}`),
      bob.agent.get(`${b}/tasks/by-key/SEC-1`),
    ];
    for (const res of await Promise.all(attempts)) expect(res.status).toBe(404);

    expect(await TaskModel.findById(task.id)).toMatchObject({ title: 'Secret task', status: 'todo', commentCount: 1 });
    expect(await TaskModel.countDocuments({ organization: orgA.id })).toBe(1);
    expect(await CommentModel.countDocuments()).toBe(1);
  });

  it("Bob's own task cannot reach Org A's comment or use Org A's task as a neighbour", async () => {
    const { b, task, comment, ownTask } = await setUp();

    expect((await bob.agent.delete(`${b}/tasks/${ownTask.id}/comments/${comment.id}`)).status).toBe(404);
    expect((await bob.agent.patch(`${b}/tasks/${ownTask.id}/comments/${comment.id}`).send({ body: 'x' })).status).toBe(404);
    expect((await bob.agent.post(`${b}/tasks/${ownTask.id}/move`).send({ status: 'todo', beforeId: task.id })).status).toBe(
      400,
    );
    expect(await CommentModel.findById(comment.id)).toMatchObject({ body: 'Secret comment' });
  });

  it('Org B summary never counts Org A tasks', async () => {
    const { b } = await setUp();
    const res = await bob.agent.get(`${b}/tasks/summary`);
    expect(res.body.data.summary).toMatchObject({ open: 1, byProject: [{ key: 'BOB', open: 1 }] });
  });

  it('an "organization" or "project" in the body is ignored', async () => {
    const { b, own, secret } = await setUp();
    const res = await bob.agent
      .post(`${b}/projects/${own.id}/tasks`)
      .send({ title: 'Sneaky', organization: orgA.id, project: secret.id });

    expect(res.status).toBe(201);
    expect(res.body.data.task).toMatchObject({ key: 'BOB-2', organizationId: orgB.id, projectId: own.id });
    expect(await TaskModel.countDocuments({ project: secret.id })).toBe(1);
  });
});
