import { describe, expect, it } from 'vitest';
import type request from 'supertest';
import { createApp } from '../src/app.js';
import { CommentModel } from '../src/models/comment.model.js';
import { LabelModel } from '../src/models/label.model.js';
import { TaskModel } from '../src/models/task.model.js';
import { positionBetween } from '../src/utils/taskPosition.js';
import { useTestDatabase } from './helpers/db.js';
import { addMember, createOrg, signUp } from './helpers/users.js';

const app = createApp();
useTestDatabase('tasks');

type Agent = ReturnType<typeof request.agent>;
type TaskJson = { id: string; key: string; number: number; status: string; position: number; [k: string]: unknown };

/**
 * Alice owns the organization. Project "DevTrack" (key DT): Pat (project manager) is the lead,
 * Dev (developer) is a member. Out is a developer in the organization but not on the project.
 */
async function team() {
  const alice = await signUp(app, 'Alice');
  const pat = await signUp(app, 'Pat');
  const dev = await signUp(app, 'Dev');
  const out = await signUp(app, 'Out');
  const org = await createOrg(alice.agent, 'College Project');
  await addMember(org.id, pat.id, 'project_manager');
  await addMember(org.id, dev.id, 'developer');
  await addMember(org.id, out.id, 'developer');

  const projectsUrl = `/api/v1/organizations/${org.id}/projects`;
  const created = await alice.agent
    .post(projectsUrl)
    .send({ name: 'DevTrack', key: 'DT', leadId: pat.id, memberIds: [dev.id] });
  if (created.status !== 201) throw new Error(JSON.stringify(created.body));
  const project = created.body.data.project as { id: string; key: string };
  const projectUrl = `${projectsUrl}/${project.id}`;
  const tasks = `${projectUrl}/tasks`;
  const labels = `${projectUrl}/labels`;

  return { alice, pat, dev, out, org, project, projectUrl, tasks, labels };
}

async function newTask(agent: Agent, url: string, body: Record<string, unknown> = {}) {
  const res = await agent.post(url).send({ title: 'A task', ...body });
  if (res.status !== 201) throw new Error(`create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.task as TaskJson;
}

async function column(url: string, agent: Agent, status: string) {
  const res = await agent.get(url).query({ status });
  return (res.body.data.tasks as TaskJson[]).map((t) => t.key);
}

describe('task positions', () => {
  it('finds the midpoint, the end, and reports when there is no room', () => {
    expect(positionBetween(null, null)).toBe(1000);
    expect(positionBetween(3000, null)).toBe(4000);
    expect(positionBetween(1000, 2000)).toBe(1500);
    expect(positionBetween(null, 1000)).toBe(500);
    expect(positionBetween(1, 1)).toBeNull();
    expect(positionBetween(5, 2)).toBeNull();
  });
});

describe('task keys', () => {
  it('numbers tasks DT-1, DT-2... and never reuses a number after a delete', async () => {
    const { alice, tasks } = await team();

    expect((await newTask(alice.agent, tasks)).key).toBe('DT-1');
    const second = await newTask(alice.agent, tasks);
    expect(second.key).toBe('DT-2');
    expect((await alice.agent.delete(`${tasks}/2`)).status).toBe(200);
    expect((await newTask(alice.agent, tasks)).key).toBe('DT-3');
  });

  it('gives tasks created at the same moment different numbers', async () => {
    const { alice, tasks } = await team();

    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => newTask(alice.agent, tasks, { title: `T${i}` })));

    const numbers = results.map((t) => t.number).sort((a, b) => a - b);
    expect(numbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('finds a task by its key in the organization, ignoring case', async () => {
    const { alice, out, org, tasks } = await team();
    await newTask(alice.agent, tasks, { title: 'Login page' });

    const res = await out.agent.get(`/api/v1/organizations/${org.id}/tasks/by-key/dt-1`);
    expect(res.status).toBe(200);
    expect(res.body.data.task).toMatchObject({ key: 'DT-1', title: 'Login page' });
    expect(res.body.data.project).toMatchObject({ key: 'DT', name: 'DevTrack' });

    for (const key of ['DT-2', 'XX-1', 'nonsense', 'DT-0']) {
      expect((await out.agent.get(`/api/v1/organizations/${org.id}/tasks/by-key/${key}`)).status).toBe(404);
    }
  });
});

describe('POST /tasks', () => {
  it('creates a task with defaults at the bottom of its column', async () => {
    const { dev, tasks } = await team();

    const first = await newTask(dev.agent, tasks, { title: '  Set up CI  ' });
    const second = await newTask(dev.agent, tasks);

    expect(first).toMatchObject({
      title: 'Set up CI',
      description: '',
      status: 'todo',
      priority: 'none',
      assignee: null,
      labels: [],
      dueDate: null,
      completedAt: null,
      commentCount: 0,
      createdBy: { name: 'Dev' },
      canDelete: true,
    });
    expect(second.position).toBeGreaterThan(first.position);
  });

  it('saves every field, and a task created as done is completed', async () => {
    const { alice, dev, tasks, labels } = await team();
    const label = (await alice.agent.post(labels).send({ name: 'Bug', color: '#EF4444' })).body.data.label;

    const task = await newTask(alice.agent, tasks, {
      title: 'Fix login',
      description: 'Cookie is not sent',
      status: 'done',
      priority: 'urgent',
      assigneeId: dev.id,
      labelIds: [label.id, label.id],
      dueDate: '2027-01-31',
    });

    expect(task).toMatchObject({
      status: 'done',
      priority: 'urgent',
      assignee: { userId: dev.id, name: 'Dev' },
      labels: [{ id: label.id, name: 'Bug', color: '#ef4444' }],
      dueDate: '2027-01-31',
    });
    expect(task.completedAt).not.toBeNull();
  });

  it.each([
    [{ title: '' }, 'empty title'],
    [{ title: 'x'.repeat(201) }, 'long title'],
    [{ status: 'later' }, 'unknown status'],
    [{ priority: 'asap' }, 'unknown priority'],
    [{ dueDate: '31/01/2027' }, 'bad date'],
    [{ assigneeId: 'nope' }, 'bad id'],
  ] as [Record<string, unknown>, string][])('rejects %j (%s) with 400', async (body) => {
    const { alice, tasks } = await team();
    const res = await alice.agent.post(tasks).send({ title: 'ok', ...body });
    expect(res.status).toBe(400);
  });

  it('only assigns project members, and only uses labels of this project', async () => {
    const { alice, out, org, tasks } = await team();

    const notMember = await alice.agent.post(tasks).send({ title: 'x', assigneeId: out.id });
    expect(notMember.status).toBe(400);
    expect(notMember.body.error.message).toBe('The assignee must be a member of this project');

    const other = await alice.agent.post(`/api/v1/organizations/${org.id}/projects`).send({ name: 'Other' });
    const otherLabel = await alice.agent
      .post(`/api/v1/organizations/${org.id}/projects/${other.body.data.project.id}/labels`)
      .send({ name: 'Bug', color: '#ef4444' });
    const res = await alice.agent.post(tasks).send({ title: 'x', labelIds: [otherLabel.body.data.label.id] });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Labels must belong to this project');
  });

  it('refuses organization members who are not on the project, and archived projects', async () => {
    const { alice, out, tasks, projectUrl } = await team();

    expect((await out.agent.post(tasks).send({ title: 'x' })).status).toBe(403);

    await alice.agent.post(`${projectUrl}/archive`);
    const res = await alice.agent.post(tasks).send({ title: 'x' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PROJECT_ARCHIVED');
  });

  it('tells the client who may edit tasks', async () => {
    const { dev, out, projectUrl } = await team();
    expect((await dev.agent.get(projectUrl)).body.data.project.canEditTasks).toBe(true);
    expect((await out.agent.get(projectUrl)).body.data.project.canEditTasks).toBe(false);
  });
});

describe('GET /tasks', () => {
  it('lets every organization member read tasks, with filters', async () => {
    const { alice, dev, out, tasks, labels } = await team();
    const bug = (await alice.agent.post(labels).send({ name: 'Bug', color: '#ef4444' })).body.data.label;
    await newTask(alice.agent, tasks, { title: 'Login page', assigneeId: dev.id, labelIds: [bug.id] });
    await newTask(alice.agent, tasks, { title: 'Signup page', status: 'in_progress', priority: 'high' });
    await newTask(dev.agent, tasks, { title: 'Write docs', assigneeId: dev.id });

    const list = async (query: Record<string, string>, agent: Agent = out.agent) =>
      ((await agent.get(tasks).query(query)).body.data.tasks as TaskJson[]).map((t) => t.key);

    expect(await list({})).toEqual(['DT-1', 'DT-2', 'DT-3']);
    expect(await list({ status: 'in_progress' })).toEqual(['DT-2']);
    expect(await list({ priority: 'high' })).toEqual(['DT-2']);
    expect(await list({ assignee: 'me' }, dev.agent)).toEqual(['DT-1', 'DT-3']);
    expect(await list({ assignee: dev.id })).toEqual(['DT-1', 'DT-3']);
    expect(await list({ assignee: 'none' })).toEqual(['DT-2']);
    expect(await list({ label: bug.id })).toEqual(['DT-1']);
    expect(await list({ q: 'PAGE' })).toEqual(['DT-1', 'DT-2']);
    expect(await list({ q: 'dt-3' })).toEqual(['DT-3']);
    expect(await list({ q: '2' })).toEqual(['DT-2']);
    expect(await list({ q: '(' })).toEqual([]); // special characters are searched literally
    expect((await out.agent.get(tasks).query({ status: 'soon' })).status).toBe(400);
  });

  it('returns one task by number, and 404 for unknown or malformed numbers', async () => {
    const { alice, out, tasks } = await team();
    await newTask(alice.agent, tasks, { title: 'Login page' });

    expect((await out.agent.get(`${tasks}/1`)).body.data.task.title).toBe('Login page');
    for (const n of ['2', '0', '-1', 'abc', '1.5']) {
      expect((await out.agent.get(`${tasks}/${n}`)).status).toBe(404);
    }
  });
});

describe('PATCH /tasks/:taskNumber', () => {
  it('records status changes and completion, and reopening clears it', async () => {
    const { dev, tasks } = await team();
    const task = await newTask(dev.agent, tasks);

    const done = (await dev.agent.patch(`${tasks}/1`).send({ status: 'done' })).body.data.task;
    expect(done.status).toBe('done');
    expect(done.completedAt).not.toBeNull();
    expect(new Date(done.statusChangedAt).getTime()).toBeGreaterThanOrEqual(new Date(task.statusChangedAt as string).getTime());

    const reopened = (await dev.agent.patch(`${tasks}/1`).send({ status: 'in_progress' })).body.data.task;
    expect(reopened.completedAt).toBeNull();
  });

  it('a status change puts the task at the bottom of the new column', async () => {
    const { dev, tasks } = await team();
    await newTask(dev.agent, tasks, { status: 'in_progress' });
    await newTask(dev.agent, tasks);

    await dev.agent.patch(`${tasks}/2`).send({ status: 'in_progress' });
    expect(await column(tasks, dev.agent, 'in_progress')).toEqual(['DT-1', 'DT-2']);
  });

  it('edits fields, unassigns, clears the due date and replaces labels', async () => {
    const { alice, dev, tasks, labels } = await team();
    const bug = (await alice.agent.post(labels).send({ name: 'Bug', color: '#ef4444' })).body.data.label;
    const ui = (await alice.agent.post(labels).send({ name: 'UI', color: '#3b82f6' })).body.data.label;
    await newTask(dev.agent, tasks, { assigneeId: dev.id, dueDate: '2027-02-01', labelIds: [bug.id] });

    const res = await dev.agent
      .patch(`${tasks}/1`)
      .send({ title: 'Renamed', priority: 'low', assigneeId: null, dueDate: null, labelIds: [ui.id] });

    expect(res.status).toBe(200);
    expect(res.body.data.task).toMatchObject({
      title: 'Renamed',
      priority: 'low',
      assignee: null,
      dueDate: null,
      labels: [{ id: ui.id, name: 'UI' }],
    });
  });

  it('refuses an empty body, a non-member assignee, and people outside the project', async () => {
    const { alice, dev, out, tasks } = await team();
    await newTask(dev.agent, tasks);

    expect((await dev.agent.patch(`${tasks}/1`).send({})).status).toBe(400);
    expect((await dev.agent.patch(`${tasks}/1`).send({ assigneeId: out.id })).status).toBe(400);
    expect((await out.agent.patch(`${tasks}/1`).send({ title: 'mine now' })).status).toBe(403);
    expect((await alice.agent.patch(`${tasks}/1`).send({ title: 'owner can' })).status).toBe(200);
  });
});

describe('POST /tasks/:taskNumber/move', () => {
  it('moves a task to the top, between two tasks, the bottom, and another column', async () => {
    const { dev, tasks } = await team();
    const [t1, t2, t3] = [await newTask(dev.agent, tasks), await newTask(dev.agent, tasks), await newTask(dev.agent, tasks)];
    const move = (n: number, body: Record<string, unknown>) => dev.agent.post(`${tasks}/${n}/move`).send(body);

    expect((await move(3, { status: 'todo', afterId: t1.id })).status).toBe(200); // top
    expect(await column(tasks, dev.agent, 'todo')).toEqual(['DT-3', 'DT-1', 'DT-2']);

    await move(2, { status: 'todo', beforeId: t3.id, afterId: t1.id }); // between
    expect(await column(tasks, dev.agent, 'todo')).toEqual(['DT-3', 'DT-2', 'DT-1']);

    await move(3, { status: 'todo' }); // bottom
    expect(await column(tasks, dev.agent, 'todo')).toEqual(['DT-2', 'DT-1', 'DT-3']);

    const res = await move(1, { status: 'in_review' }); // empty column
    expect(res.body.data.task.status).toBe('in_review');
    expect(await column(tasks, dev.agent, 'todo')).toEqual(['DT-2', 'DT-3']);

    await move(2, { status: 'in_review', beforeId: t1.id }); // below DT-1
    expect(await column(tasks, dev.agent, 'in_review')).toEqual(['DT-1', 'DT-2']);
    void t2;
  });

  it('renumbers a column when there is no room left between two tasks', async () => {
    const { dev, tasks } = await team();
    const a = await newTask(dev.agent, tasks);
    const b = await newTask(dev.agent, tasks);
    await newTask(dev.agent, tasks);
    // Squeeze A and B together, as if many tasks had been dropped between them.
    await TaskModel.updateOne({ _id: a.id }, { position: 1 });
    await TaskModel.updateOne({ _id: b.id }, { position: 1 + 1e-9 });

    const res = await dev.agent.post(`${tasks}/3/move`).send({ status: 'todo', beforeId: a.id, afterId: b.id });

    expect(res.status).toBe(200);
    expect(await column(tasks, dev.agent, 'todo')).toEqual(['DT-1', 'DT-3', 'DT-2']);
  });

  it('marks a task moved to done as completed', async () => {
    const { dev, tasks } = await team();
    await newTask(dev.agent, tasks);
    const res = await dev.agent.post(`${tasks}/1/move`).send({ status: 'done' });
    expect(res.body.data.task.completedAt).not.toBeNull();
  });

  it('rejects neighbours from another column, itself, and the wrong order', async () => {
    const { dev, out, tasks } = await team();
    const t1 = await newTask(dev.agent, tasks);
    const t2 = await newTask(dev.agent, tasks);
    const t3 = await newTask(dev.agent, tasks, { status: 'done' });
    const move = (body: Record<string, unknown>, agent: Agent = dev.agent) => agent.post(`${tasks}/1/move`).send(body);

    expect((await move({ status: 'todo', beforeId: t3.id })).status).toBe(400);
    expect((await move({ status: 'todo', beforeId: t1.id })).status).toBe(400);
    expect((await move({ status: 'done', beforeId: t3.id, afterId: t2.id })).status).toBe(400);
    expect((await move({ status: 'soon' })).status).toBe(400);
    expect((await move({ status: 'done' }, out.agent)).status).toBe(403);
  });
});

describe('DELETE /tasks/:taskNumber', () => {
  it('lets the creator and managers delete, but not other members', async () => {
    const { alice, pat, dev, tasks } = await team();
    await newTask(alice.agent, tasks); // DT-1, by Alice
    await newTask(dev.agent, tasks); // DT-2, by Dev
    await newTask(dev.agent, tasks); // DT-3, by Dev

    const byDev = await dev.agent.delete(`${tasks}/1`);
    expect(byDev.status).toBe(403);
    expect((await dev.agent.get(`${tasks}/1`)).body.data.task.canDelete).toBe(false);

    expect((await dev.agent.delete(`${tasks}/2`)).status).toBe(200); // creator
    expect((await pat.agent.delete(`${tasks}/1`)).status).toBe(200); // the lead
    expect((await alice.agent.delete(`${tasks}/3`)).status).toBe(200); // owner
    expect(await TaskModel.countDocuments()).toBe(0);
  });

  it("deletes the task's comments too", async () => {
    const { dev, tasks } = await team();
    await newTask(dev.agent, tasks);
    await dev.agent.post(`${tasks}/1/comments`).send({ body: 'hi' });

    await dev.agent.delete(`${tasks}/1`);
    expect(await CommentModel.countDocuments()).toBe(0);
  });
});

describe('labels', () => {
  it('lets managers create, rename, recolor and delete labels; everyone can list them', async () => {
    const { pat, out, labels } = await team();

    const created = await pat.agent.post(labels).send({ name: ' Bug ', color: '#EF4444' });
    expect(created.status).toBe(201);
    expect(created.body.data.label).toMatchObject({ name: 'Bug', color: '#ef4444' });
    await pat.agent.post(labels).send({ name: 'api', color: '#000000' });

    expect((await out.agent.get(labels)).body.data.labels.map((l: { name: string }) => l.name)).toEqual(['api', 'Bug']);

    const id = created.body.data.label.id;
    const renamed = await pat.agent.patch(`${labels}/${id}`).send({ name: 'Defect', color: '#f97316' });
    expect(renamed.body.data.label).toMatchObject({ name: 'Defect', color: '#f97316' });

    expect((await pat.agent.delete(`${labels}/${id}`)).status).toBe(200);
    expect(await LabelModel.countDocuments()).toBe(1);
  });

  it('refuses duplicate names (ignoring case), bad colors and non-managers', async () => {
    const { alice, dev, labels } = await team();
    await alice.agent.post(labels).send({ name: 'Bug', color: '#ef4444' });
    const ui = (await alice.agent.post(labels).send({ name: 'UI', color: '#3b82f6' })).body.data.label;

    const dup = await alice.agent.post(labels).send({ name: 'BUG', color: '#000000' });
    expect(dup.status).toBe(409);
    expect((await alice.agent.patch(`${labels}/${ui.id}`).send({ name: 'bug' })).status).toBe(409);
    expect((await alice.agent.post(labels).send({ name: 'X', color: 'red' })).status).toBe(400);
    expect((await alice.agent.patch(`${labels}/${ui.id}`).send({})).status).toBe(400);
    expect((await alice.agent.delete(`${labels}/nope`)).status).toBe(400);
    expect((await alice.agent.delete(`${labels}/0123456789abcdef01234567`)).status).toBe(404);
    expect((await dev.agent.post(labels).send({ name: 'Mine', color: '#000000' })).status).toBe(403);
  });

  it('deleting a label removes it from tasks', async () => {
    const { alice, tasks, labels } = await team();
    const bug = (await alice.agent.post(labels).send({ name: 'Bug', color: '#ef4444' })).body.data.label;
    await newTask(alice.agent, tasks, { labelIds: [bug.id] });

    await alice.agent.delete(`${labels}/${bug.id}`);
    expect((await alice.agent.get(`${tasks}/1`)).body.data.task.labels).toEqual([]);
  });
});

describe('comments', () => {
  it('adds comments, counts them, and lists them oldest first in pages', async () => {
    const { dev, out, tasks } = await team();
    await newTask(dev.agent, tasks);
    for (const body of ['one', 'two', 'three']) {
      expect((await dev.agent.post(`${tasks}/1/comments`).send({ body })).status).toBe(201);
    }

    expect((await out.agent.get(`${tasks}/1`)).body.data.task.commentCount).toBe(3);

    const first = await out.agent.get(`${tasks}/1/comments`).query({ limit: 2 });
    expect(first.body.data.comments.map((c: { body: string }) => c.body)).toEqual(['one', 'two']);
    expect(first.body.data.comments[0]).toMatchObject({ author: { name: 'Dev' }, editedAt: null, canEdit: false });

    const second = await out.agent.get(`${tasks}/1/comments`).query({ limit: 2, cursor: first.body.data.nextCursor });
    expect(second.body.data.comments.map((c: { body: string }) => c.body)).toEqual(['three']);
    expect(second.body.data.nextCursor).toBeNull();
  });

  it('only project members comment; only the author edits', async () => {
    const { alice, dev, out, tasks } = await team();
    await newTask(dev.agent, tasks);

    expect((await out.agent.post(`${tasks}/1/comments`).send({ body: 'hi' })).status).toBe(403);
    expect((await dev.agent.post(`${tasks}/1/comments`).send({ body: '   ' })).status).toBe(400);

    const comment = (await dev.agent.post(`${tasks}/1/comments`).send({ body: 'first' })).body.data.comment;
    const url = `${tasks}/1/comments/${comment.id}`;

    expect((await alice.agent.patch(url).send({ body: 'owner edit' })).status).toBe(403);
    const edited = await dev.agent.patch(url).send({ body: 'fixed typo' });
    expect(edited.body.data.comment).toMatchObject({ body: 'fixed typo', canEdit: true });
    expect(edited.body.data.comment.editedAt).not.toBeNull();
  });

  it('the author and managers delete comments, and the count goes down', async () => {
    const { pat, dev, out, tasks, alice } = await team();
    await addMemberToProject(alice.agent, tasks, out.id);
    await newTask(dev.agent, tasks);
    const c1 = (await dev.agent.post(`${tasks}/1/comments`).send({ body: 'a' })).body.data.comment;
    const c2 = (await dev.agent.post(`${tasks}/1/comments`).send({ body: 'b' })).body.data.comment;

    expect((await out.agent.delete(`${tasks}/1/comments/${c1.id}`)).status).toBe(403);
    expect((await dev.agent.delete(`${tasks}/1/comments/${c1.id}`)).status).toBe(200);
    expect((await pat.agent.delete(`${tasks}/1/comments/${c2.id}`)).status).toBe(200);
    expect((await pat.agent.delete(`${tasks}/1/comments/${c2.id}`)).status).toBe(404);
    expect((await dev.agent.get(`${tasks}/1`)).body.data.task.commentCount).toBe(0);
  });
});

/** tasks URL is ".../projects/:id/tasks"; members live at ".../projects/:id/members". */
async function addMemberToProject(agent: Agent, tasksUrl: string, userId: string) {
  const res = await agent.post(tasksUrl.replace(/\/tasks$/, '/members')).send({ userId });
  if (res.status !== 200) throw new Error(JSON.stringify(res.body));
}

describe('cleanup', () => {
  it('removing someone from the project unassigns their tasks there', async () => {
    const { alice, dev, tasks, projectUrl } = await team();
    await newTask(alice.agent, tasks, { assigneeId: dev.id });

    await alice.agent.delete(`${projectUrl}/members/${dev.id}`);
    expect((await alice.agent.get(`${tasks}/1`)).body.data.task.assignee).toBeNull();
  });

  it('removing someone from the organization unassigns their tasks', async () => {
    const { alice, dev, org, tasks } = await team();
    await newTask(alice.agent, tasks, { assigneeId: dev.id });

    expect((await alice.agent.delete(`/api/v1/organizations/${org.id}/members/${dev.id}`)).status).toBe(200);
    expect((await alice.agent.get(`${tasks}/1`)).body.data.task.assignee).toBeNull();
  });

  it("deleting a project deletes its tasks, comments and labels, and nothing else", async () => {
    const { alice, org, tasks, labels, projectUrl } = await team();
    const bug = (await alice.agent.post(labels).send({ name: 'Bug', color: '#ef4444' })).body.data.label;
    await newTask(alice.agent, tasks, { labelIds: [bug.id] });
    await alice.agent.post(`${tasks}/1/comments`).send({ body: 'hi' });

    const other = (await alice.agent.post(`/api/v1/organizations/${org.id}/projects`).send({ name: 'Other' })).body.data
      .project;
    await newTask(alice.agent, `/api/v1/organizations/${org.id}/projects/${other.id}/tasks`);

    await alice.agent.post(`${projectUrl}/archive`);
    expect((await alice.agent.delete(projectUrl)).status).toBe(200);

    expect(await TaskModel.countDocuments()).toBe(1);
    expect(await CommentModel.countDocuments()).toBe(0);
    expect(await LabelModel.countDocuments()).toBe(0);
  });

  it('archived projects are read-only for tasks, labels and comments', async () => {
    const { alice, tasks, labels, projectUrl } = await team();
    await newTask(alice.agent, tasks);
    const comment = (await alice.agent.post(`${tasks}/1/comments`).send({ body: 'hi' })).body.data.comment;
    await alice.agent.post(`${projectUrl}/archive`);

    const writes = [
      alice.agent.patch(`${tasks}/1`).send({ title: 'x' }),
      alice.agent.post(`${tasks}/1/move`).send({ status: 'done' }),
      alice.agent.delete(`${tasks}/1`),
      alice.agent.post(`${tasks}/1/comments`).send({ body: 'x' }),
      alice.agent.patch(`${tasks}/1/comments/${comment.id}`).send({ body: 'x' }),
      alice.agent.delete(`${tasks}/1/comments/${comment.id}`),
      alice.agent.post(labels).send({ name: 'Bug', color: '#ef4444' }),
    ];
    for (const res of await Promise.all(writes)) expect(res.status).toBe(409);

    // Reading still works.
    expect((await alice.agent.get(tasks)).status).toBe(200);
    expect((await alice.agent.get(`${tasks}/1/comments`)).status).toBe(200);
  });
});
