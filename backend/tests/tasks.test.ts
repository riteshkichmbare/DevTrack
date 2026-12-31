import { describe, expect, it } from 'vitest';
import type request from 'supertest';
import { createApp } from '../src/app.js';
import { CommentModel } from '../src/models/comment.model.js';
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

  const orgUrl = `/api/v1/organizations/${org.id}`;
  const created = await alice.agent
    .post(`${orgUrl}/projects`)
    .send({ name: 'DevTrack', key: 'DT', leadId: pat.id, memberIds: [dev.id] });
  if (created.status !== 201) throw new Error(JSON.stringify(created.body));
  const project = created.body.data.project as { id: string; key: string };
  const projectUrl = `${orgUrl}/projects/${project.id}`;

  return {
    alice,
    pat,
    dev,
    out,
    org,
    orgUrl,
    project,
    projectUrl,
    /** List and create: under the project. */
    tasks: `${projectUrl}/tasks`,
    /** One task: under the organization, by id. */
    task: (id: string) => `${orgUrl}/tasks/${id}`,
  };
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
    expect(positionBetween(1, 1.0001)).toBeNull();
    expect(positionBetween(5, 2)).toBeNull();
  });
});

describe('task keys', () => {
  it('numbers tasks DT-1, DT-2... and never reuses a number after a delete', async () => {
    const { alice, tasks, task } = await team();

    expect((await newTask(alice.agent, tasks)).key).toBe('DT-1');
    const second = await newTask(alice.agent, tasks);
    expect(second.key).toBe('DT-2');
    expect((await alice.agent.delete(task(second.id))).status).toBe(200);
    expect((await newTask(alice.agent, tasks)).key).toBe('DT-3');
  });

  it('gives tasks created at the same moment different numbers', async () => {
    const { alice, tasks } = await team();

    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => newTask(alice.agent, tasks, { title: `T${i}` })));

    const numbers = results.map((t) => t.number).sort((a, b) => a - b);
    expect(numbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('finds a task by its key in the organization, ignoring case', async () => {
    const { alice, out, orgUrl, tasks } = await team();
    await newTask(alice.agent, tasks, { title: 'Login page' });

    const res = await out.agent.get(`${orgUrl}/tasks/by-key/dt-1`);
    expect(res.status).toBe(200);
    expect(res.body.data.task).toMatchObject({ key: 'DT-1', title: 'Login page' });
    expect(res.body.data.project).toMatchObject({ key: 'DT', name: 'DevTrack' });

    for (const key of ['DT-2', 'XX-1', 'nonsense', 'DT-0']) {
      expect((await out.agent.get(`${orgUrl}/tasks/by-key/${key}`)).status).toBe(404);
    }
  });
});

describe('GET /tasks/search (Ctrl+K)', () => {
  it('finds tasks across projects by title, key or number, exact key first', async () => {
    const { alice, out, orgUrl, tasks } = await team();
    const other = await alice.agent.post(`${orgUrl}/projects`).send({ name: 'Mobile', key: 'MOB' });
    const mobTasks = `${orgUrl}/projects/${other.body.data.project.id}/tasks`;
    await newTask(alice.agent, tasks, { title: 'Login page' }); // DT-1
    await newTask(alice.agent, tasks, { title: 'Fix the 2 login bugs' }); // DT-2
    await newTask(alice.agent, mobTasks, { title: 'Login screen' }); // MOB-1
    await newTask(alice.agent, mobTasks, { title: 'Push notifications' }); // MOB-2

    // Any organization member can search, also outside the project.
    const byTitle = await out.agent.get(`${orgUrl}/tasks/search`).query({ q: 'LOGIN' });
    expect(byTitle.status).toBe(200);
    expect(byTitle.body.data.tasks.map((t: TaskJson) => t.key).sort()).toEqual(['DT-1', 'DT-2', 'MOB-1']);
    expect(byTitle.body.data.tasks.find((t: TaskJson) => t.key === 'MOB-1')).toMatchObject({
      title: 'Login screen',
      status: 'todo',
      project: { key: 'MOB', name: 'Mobile' },
    });

    const byKey = await out.agent.get(`${orgUrl}/tasks/search`).query({ q: 'mob-2' });
    expect(byKey.body.data.tasks.map((t: TaskJson) => t.key)).toEqual(['MOB-2']);

    // "2" is DT-2 and MOB-2 by number, and also the title "Fix the 2 login bugs".
    const byNumber = await out.agent.get(`${orgUrl}/tasks/search`).query({ q: '2' });
    expect(byNumber.body.data.tasks.map((t: TaskJson) => t.key).sort()).toEqual(['DT-2', 'MOB-2']);

    // Regex characters are plain text.
    const odd = await out.agent.get(`${orgUrl}/tasks/search`).query({ q: '.*' });
    expect(odd.body.data.tasks).toEqual([]);
  });

  it('keeps to the organization, caps the results and rejects an empty query', async () => {
    const { alice, orgUrl, tasks } = await team();
    for (let i = 0; i < 12; i++) await newTask(alice.agent, tasks, { title: `Setup step ${i}` });

    const stranger = await signUp(app, 'Stranger');
    expect((await stranger.agent.get(`${orgUrl}/tasks/search`).query({ q: 'setup' })).status).toBe(404);

    const capped = await alice.agent.get(`${orgUrl}/tasks/search`).query({ q: 'setup' });
    expect(capped.body.data.tasks).toHaveLength(8);
    const more = await alice.agent.get(`${orgUrl}/tasks/search`).query({ q: 'setup', limit: 20 });
    expect(more.body.data.tasks).toHaveLength(12);

    expect((await alice.agent.get(`${orgUrl}/tasks/search`).query({ q: '  ' })).status).toBe(400);
    expect((await alice.agent.get(`${orgUrl}/tasks/search`).query({ q: 'x', limit: 500 })).status).toBe(400);
  });
});

describe('POST /projects/:projectId/tasks', () => {
  it('creates a task with defaults at the bottom of its column', async () => {
    const { dev, tasks } = await team();

    const first = await newTask(dev.agent, tasks, { title: '  Set up CI  ' });
    const second = await newTask(dev.agent, tasks);

    expect(first).toMatchObject({
      title: 'Set up CI',
      description: '',
      status: 'todo',
      priority: 'medium',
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

  it('saves every field, and a task created as completed has completedAt', async () => {
    const { alice, dev, tasks } = await team();

    const task = await newTask(alice.agent, tasks, {
      title: 'Fix login',
      description: 'Cookie is not sent',
      status: 'completed',
      priority: 'urgent',
      assigneeId: dev.id,
      labels: [' frontend ', 'Bug', 'bug', 'FRONTEND'],
      dueDate: '2027-01-31',
    });

    expect(task).toMatchObject({
      status: 'completed',
      priority: 'urgent',
      assignee: { userId: dev.id, name: 'Dev' },
      labels: ['frontend', 'Bug'],
      dueDate: '2027-01-31',
    });
    expect(task.completedAt).not.toBeNull();
  });

  it.each(['backlog', 'todo', 'in_progress', 'in_review', 'completed', 'blocked'])('accepts status %s', async (status) => {
    const { dev, tasks } = await team();
    expect((await newTask(dev.agent, tasks, { status })).status).toBe(status);
  });

  it.each([
    [{ title: '' }, 'empty title'],
    [{ title: 'x'.repeat(201) }, 'long title'],
    [{ status: 'done' }, 'unknown status'],
    [{ priority: 'none' }, 'unknown priority'],
    [{ dueDate: '31/01/2027' }, 'bad date'],
    [{ dueDate: '2027-02-30' }, 'day that does not exist'],
    [{ dueDate: '1999-12-31' }, 'year before 2000'],
    [{ dueDate: '2101-01-01' }, 'year after 2100'],
    [{ assigneeId: 'nope' }, 'bad id'],
    [{ labels: ['x'.repeat(31)] }, 'long label'],
    [{ labels: ['  '] }, 'empty label'],
    [{ labels: Array.from({ length: 11 }, (_, i) => `l${i}`) }, '11 labels'],
    [{ labels: 'frontend' }, 'labels not a list'],
  ] as [Record<string, unknown>, string][])('rejects %j (%s) with 400', async (body) => {
    const { alice, tasks } = await team();
    const res = await alice.agent.post(tasks).send({ title: 'ok', ...body });
    expect(res.status).toBe(400);
  });

  it('only assigns project members', async () => {
    const { alice, out, tasks } = await team();

    const res = await alice.agent.post(tasks).send({ title: 'x', assigneeId: out.id });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('The assignee must be a member of this project');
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

describe('GET /projects/:projectId/tasks', () => {
  it('returns every task sorted by board column, then position', async () => {
    const { dev, tasks } = await team();
    await newTask(dev.agent, tasks, { status: 'blocked' }); // DT-1
    await newTask(dev.agent, tasks, { status: 'todo' }); // DT-2
    await newTask(dev.agent, tasks, { status: 'backlog' }); // DT-3
    await newTask(dev.agent, tasks, { status: 'todo' }); // DT-4
    await newTask(dev.agent, tasks, { status: 'completed' }); // DT-5

    const res = await dev.agent.get(tasks);
    expect(res.body.data.tasks.map((t: TaskJson) => t.key)).toEqual(['DT-3', 'DT-2', 'DT-4', 'DT-5', 'DT-1']);
  });

  it('lets every organization member read tasks, with optional filters', async () => {
    const { alice, dev, out, tasks } = await team();
    await newTask(alice.agent, tasks, { title: 'Login page', assigneeId: dev.id, labels: ['Bug'] });
    await newTask(alice.agent, tasks, { title: 'Signup page', status: 'in_progress', priority: 'high' });
    await newTask(dev.agent, tasks, { title: 'Write docs', assigneeId: dev.id });

    const list = async (query: Record<string, string>, agent: Agent = out.agent) =>
      ((await agent.get(tasks).query(query)).body.data.tasks as TaskJson[]).map((t) => t.key);

    expect(await list({})).toEqual(['DT-1', 'DT-3', 'DT-2']);
    expect(await list({ status: 'in_progress' })).toEqual(['DT-2']);
    expect(await list({ priority: 'high' })).toEqual(['DT-2']);
    expect(await list({ assignee: 'me' }, dev.agent)).toEqual(['DT-1', 'DT-3']);
    expect(await list({ assignee: dev.id })).toEqual(['DT-1', 'DT-3']);
    expect(await list({ assignee: 'none' })).toEqual(['DT-2']);
    expect(await list({ label: 'bug' })).toEqual(['DT-1']);
    expect(await list({ q: 'PAGE' })).toEqual(['DT-1', 'DT-2']);
    expect(await list({ q: 'dt-3' })).toEqual(['DT-3']);
    expect(await list({ q: '(' })).toEqual([]); // special characters are searched literally
    expect((await out.agent.get(tasks).query({ status: 'soon' })).status).toBe(400);
  });
});

describe('GET /tasks/:taskId', () => {
  it('returns the task with its comments, oldest first', async () => {
    const { alice, dev, out, tasks, task } = await team();
    const t = await newTask(alice.agent, tasks, { title: 'Login page' });
    await dev.agent.post(`${task(t.id)}/comments`).send({ body: 'first' });
    await alice.agent.post(`${task(t.id)}/comments`).send({ body: 'second' });

    const res = await out.agent.get(task(t.id));
    expect(res.status).toBe(200);
    expect(res.body.data.task).toMatchObject({ title: 'Login page', commentCount: 2 });
    expect(res.body.data.comments).toMatchObject([
      { body: 'first', author: { name: 'Dev' }, taskId: t.id },
      { body: 'second', author: { name: 'Alice' } },
    ]);
  });

  it('gives 404 for unknown and malformed ids', async () => {
    const { out, task } = await team();
    expect((await out.agent.get(task('0123456789abcdef01234567'))).status).toBe(404);
    expect((await out.agent.get(task('nope'))).status).toBe(404);
  });
});

describe('PATCH /tasks/:taskId', () => {
  it('records completion, and leaving completed clears it', async () => {
    const { dev, tasks, task } = await team();
    const t = await newTask(dev.agent, tasks);

    const done = (await dev.agent.patch(task(t.id)).send({ status: 'completed' })).body.data.task;
    expect(done.status).toBe('completed');
    expect(done.completedAt).not.toBeNull();

    const reopened = (await dev.agent.patch(task(t.id)).send({ status: 'blocked' })).body.data.task;
    expect(reopened.completedAt).toBeNull();
  });

  it('a status change without a position puts the task at the bottom of the new column', async () => {
    const { dev, tasks, task } = await team();
    await newTask(dev.agent, tasks, { status: 'in_progress' });
    const t2 = await newTask(dev.agent, tasks);

    await dev.agent.patch(task(t2.id)).send({ status: 'in_progress' });
    expect(await column(tasks, dev.agent, 'in_progress')).toEqual(['DT-1', 'DT-2']);
  });

  it('a drag sends status and a position between the new neighbours', async () => {
    const { dev, tasks, task } = await team();
    const t1 = await newTask(dev.agent, tasks); // 1000
    await newTask(dev.agent, tasks); // 2000
    const t3 = await newTask(dev.agent, tasks, { status: 'in_review' });

    const res = await dev.agent.patch(task(t3.id)).send({ status: 'todo', position: 1500 });
    expect(res.body.data.task).toMatchObject({ status: 'todo', position: 1500 });
    expect(await column(tasks, dev.agent, 'todo')).toEqual(['DT-1', 'DT-3', 'DT-2']);

    await dev.agent.patch(task(t1.id)).send({ position: 3000 });
    expect(await column(tasks, dev.agent, 'todo')).toEqual(['DT-3', 'DT-2', 'DT-1']);
  });

  it('renumbers the column when a position lands too close to a neighbour', async () => {
    const { dev, tasks, task } = await team();
    await newTask(dev.agent, tasks); // 1000
    await newTask(dev.agent, tasks); // 2000
    const t3 = await newTask(dev.agent, tasks); // 3000

    const res = await dev.agent.patch(task(t3.id)).send({ position: 1000.0001 });

    expect(res.status).toBe(200);
    expect(await column(tasks, dev.agent, 'todo')).toEqual(['DT-1', 'DT-3', 'DT-2']);
    const positions = (await TaskModel.find().sort({ position: 1 })).map((t) => t.position);
    expect(positions).toEqual([1000, 2000, 3000]);
    expect(res.body.data.task.position).toBe(2000);
  });

  it('edits fields, unassigns, clears the due date and replaces labels', async () => {
    const { dev, tasks, task } = await team();
    const t = await newTask(dev.agent, tasks, { assigneeId: dev.id, dueDate: '2027-02-01', labels: ['bug'] });

    const res = await dev.agent
      .patch(task(t.id))
      .send({ title: 'Renamed', priority: 'low', assigneeId: null, dueDate: null, labels: ['ui', 'UI'] });

    expect(res.status).toBe(200);
    expect(res.body.data.task).toMatchObject({
      title: 'Renamed',
      priority: 'low',
      assignee: null,
      dueDate: null,
      labels: ['ui'],
    });
  });

  it('refuses an empty body, bad positions, a non-member assignee, and people outside the project', async () => {
    const { alice, dev, out, tasks, task } = await team();
    const t = await newTask(dev.agent, tasks);

    expect((await dev.agent.patch(task(t.id)).send({})).status).toBe(400);
    for (const position of [0, -5, '1000', null]) {
      expect((await dev.agent.patch(task(t.id)).send({ position })).status).toBe(400);
    }
    expect((await dev.agent.patch(task(t.id)).send({ assigneeId: out.id })).status).toBe(400);
    expect((await out.agent.patch(task(t.id)).send({ title: 'mine now' })).status).toBe(403);
    expect((await alice.agent.patch(task(t.id)).send({ title: 'owner can' })).status).toBe(200);
  });
});

describe('POST /tasks/:taskId/move (server-side positions)', () => {
  it('moves a task to the top, between two tasks, the bottom, and another column', async () => {
    const { dev, tasks, task } = await team();
    const [t1, t2, t3] = [await newTask(dev.agent, tasks), await newTask(dev.agent, tasks), await newTask(dev.agent, tasks)];
    const move = (t: TaskJson, body: Record<string, unknown>) => dev.agent.post(`${task(t.id)}/move`).send(body);

    expect((await move(t3, { status: 'todo', afterId: t1.id })).status).toBe(200); // top
    expect(await column(tasks, dev.agent, 'todo')).toEqual(['DT-3', 'DT-1', 'DT-2']);

    await move(t2, { status: 'todo', beforeId: t3.id, afterId: t1.id }); // between
    expect(await column(tasks, dev.agent, 'todo')).toEqual(['DT-3', 'DT-2', 'DT-1']);

    await move(t3, { status: 'todo' }); // bottom
    expect(await column(tasks, dev.agent, 'todo')).toEqual(['DT-2', 'DT-1', 'DT-3']);

    const res = await move(t1, { status: 'in_review' }); // empty column
    expect(res.body.data.task.status).toBe('in_review');

    await move(t2, { status: 'in_review', beforeId: t1.id }); // below DT-1
    expect(await column(tasks, dev.agent, 'in_review')).toEqual(['DT-1', 'DT-2']);
  });

  it('renumbers a column when there is no room left between two tasks', async () => {
    const { dev, tasks, task } = await team();
    const a = await newTask(dev.agent, tasks);
    const b = await newTask(dev.agent, tasks);
    const c = await newTask(dev.agent, tasks);
    await TaskModel.updateOne({ _id: a.id }, { position: 1 });
    await TaskModel.updateOne({ _id: b.id }, { position: 1.0001 });

    const res = await dev.agent.post(`${task(c.id)}/move`).send({ status: 'todo', beforeId: a.id, afterId: b.id });

    expect(res.status).toBe(200);
    expect(await column(tasks, dev.agent, 'todo')).toEqual(['DT-1', 'DT-3', 'DT-2']);
  });

  it('rejects neighbours from another column, itself, and the wrong order', async () => {
    const { dev, out, tasks, task } = await team();
    const t1 = await newTask(dev.agent, tasks);
    const t2 = await newTask(dev.agent, tasks);
    const t3 = await newTask(dev.agent, tasks, { status: 'completed' });
    const move = (body: Record<string, unknown>, agent: Agent = dev.agent) => agent.post(`${task(t1.id)}/move`).send(body);

    expect((await move({ status: 'todo', beforeId: t3.id })).status).toBe(400);
    expect((await move({ status: 'todo', beforeId: t1.id })).status).toBe(400);
    expect((await move({ status: 'completed', beforeId: t3.id, afterId: t2.id })).status).toBe(400);
    expect((await move({ status: 'completed' }, out.agent)).status).toBe(403);
  });
});

describe('DELETE /tasks/:taskId', () => {
  it('lets the creator and managers delete, but not other members', async () => {
    const { alice, pat, dev, tasks, task } = await team();
    const byAlice = await newTask(alice.agent, tasks);
    const byDev1 = await newTask(dev.agent, tasks);
    const byDev2 = await newTask(dev.agent, tasks);

    expect((await dev.agent.delete(task(byAlice.id))).status).toBe(403);
    expect((await dev.agent.get(task(byAlice.id))).body.data.task.canDelete).toBe(false);

    expect((await dev.agent.delete(task(byDev1.id))).status).toBe(200); // creator
    expect((await pat.agent.delete(task(byAlice.id))).status).toBe(200); // the lead
    expect((await alice.agent.delete(task(byDev2.id))).status).toBe(200); // owner
    expect(await TaskModel.countDocuments()).toBe(0);
  });

  it("deletes the task's comments too", async () => {
    const { dev, tasks, task } = await team();
    const t = await newTask(dev.agent, tasks);
    await dev.agent.post(`${task(t.id)}/comments`).send({ body: 'hi' });

    await dev.agent.delete(task(t.id));
    expect(await CommentModel.countDocuments()).toBe(0);
  });
});

describe('comments', () => {
  it('adds comments, counts them, and lists them in pages', async () => {
    const { dev, out, tasks, task } = await team();
    const t = await newTask(dev.agent, tasks);
    for (const body of ['one', 'two', 'three']) {
      expect((await dev.agent.post(`${task(t.id)}/comments`).send({ body })).status).toBe(201);
    }

    expect((await out.agent.get(task(t.id))).body.data.task.commentCount).toBe(3);

    const first = await out.agent.get(`${task(t.id)}/comments`).query({ limit: 2 });
    expect(first.body.data.comments.map((c: { body: string }) => c.body)).toEqual(['one', 'two']);
    expect(first.body.data.comments[0]).toMatchObject({ author: { name: 'Dev' }, editedAt: null, canEdit: false });

    const second = await out.agent.get(`${task(t.id)}/comments`).query({ limit: 2, cursor: first.body.data.nextCursor });
    expect(second.body.data.comments.map((c: { body: string }) => c.body)).toEqual(['three']);
    expect(second.body.data.nextCursor).toBeNull();
  });

  it('only project members comment; only the author edits', async () => {
    const { alice, dev, out, tasks, task } = await team();
    const t = await newTask(dev.agent, tasks);

    expect((await out.agent.post(`${task(t.id)}/comments`).send({ body: 'hi' })).status).toBe(403);
    expect((await dev.agent.post(`${task(t.id)}/comments`).send({ body: '   ' })).status).toBe(400);

    const comment = (await dev.agent.post(`${task(t.id)}/comments`).send({ body: 'first' })).body.data.comment;
    const url = `${task(t.id)}/comments/${comment.id}`;

    expect((await alice.agent.patch(url).send({ body: 'owner edit' })).status).toBe(403);
    const edited = await dev.agent.patch(url).send({ body: 'fixed typo' });
    expect(edited.body.data.comment).toMatchObject({ body: 'fixed typo', canEdit: true });
    expect(edited.body.data.comment.editedAt).not.toBeNull();
  });

  it('the author and managers delete comments, and the count goes down', async () => {
    const { alice, pat, dev, out, projectUrl, tasks, task } = await team();
    await alice.agent.post(`${projectUrl}/members`).send({ userId: out.id });
    const t = await newTask(dev.agent, tasks);
    const c1 = (await dev.agent.post(`${task(t.id)}/comments`).send({ body: 'a' })).body.data.comment;
    const c2 = (await dev.agent.post(`${task(t.id)}/comments`).send({ body: 'b' })).body.data.comment;

    expect((await out.agent.delete(`${task(t.id)}/comments/${c1.id}`)).status).toBe(403);
    expect((await dev.agent.delete(`${task(t.id)}/comments/${c1.id}`)).status).toBe(200);
    expect((await pat.agent.delete(`${task(t.id)}/comments/${c2.id}`)).status).toBe(200);
    expect((await pat.agent.delete(`${task(t.id)}/comments/${c2.id}`)).status).toBe(404);
    expect((await dev.agent.get(task(t.id))).body.data.task.commentCount).toBe(0);
  });
});

describe('GET /tasks/summary', () => {
  it('counts open, overdue, assigned-to-me and completed-this-week tasks per active project', async () => {
    const { alice, dev, orgUrl, tasks } = await team();
    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

    await newTask(alice.agent, tasks, { assigneeId: dev.id }); // open, mine (for Dev)
    await newTask(alice.agent, tasks, { assigneeId: dev.id, dueDate: day(-3) }); // open, overdue, mine
    await newTask(alice.agent, tasks, { dueDate: day(3) }); // open, not overdue
    await newTask(alice.agent, tasks, { status: 'completed', assigneeId: dev.id, dueDate: day(-3) }); // completed this week
    const old = await newTask(alice.agent, tasks, { status: 'completed' });
    await TaskModel.updateOne({ _id: old.id }, { completedAt: new Date('2020-01-01') }); // completed long ago

    // An empty active project is listed with zeros; an archived one is left out.
    const empty = (await alice.agent.post(`${orgUrl}/projects`).send({ name: 'Analytics' })).body.data.project;
    const archived = (await alice.agent.post(`${orgUrl}/projects`).send({ name: 'Zeta Old' })).body.data.project;
    await newTask(alice.agent, `${orgUrl}/projects/${archived.id}/tasks`);
    await alice.agent.post(`${orgUrl}/projects/${archived.id}/archive`);

    const res = await dev.agent.get(`${orgUrl}/tasks/summary`);

    expect(res.status).toBe(200);
    expect(res.body.data.summary).toEqual({
      open: 3,
      overdue: 1,
      assignedToMe: 2,
      completedThisWeek: 1,
      byProject: [
        { projectId: empty.id, name: 'Analytics', key: 'ANA', open: 0, overdue: 0, assignedToMe: 0, completedThisWeek: 0 },
        expect.objectContaining({ name: 'DevTrack', key: 'DT', open: 3, overdue: 1, assignedToMe: 2, completedThisWeek: 1 }),
      ],
    });
  });
});

describe('GET /tasks/insights', () => {
  it('returns status, open-by-priority, per-project completion, a 14-day trend and workload', async () => {
    const { alice, pat, dev, out, orgUrl, tasks } = await team();
    await newTask(alice.agent, tasks, { status: 'todo', priority: 'high', assigneeId: dev.id });
    await newTask(alice.agent, tasks, { status: 'in_progress', priority: 'urgent', assigneeId: dev.id });
    await newTask(alice.agent, tasks, { status: 'blocked', assigneeId: pat.id });
    await newTask(alice.agent, tasks, { status: 'backlog', priority: 'low' }); // unassigned
    await newTask(alice.agent, tasks, { status: 'completed', priority: 'urgent', assigneeId: dev.id }); // today
    const old = await newTask(alice.agent, tasks, { status: 'completed' });
    await TaskModel.updateOne({ _id: old.id }, { completedAt: new Date(Date.now() - 30 * 86_400_000) }); // outside the trend

    const empty = (await alice.agent.post(`${orgUrl}/projects`).send({ name: 'Analytics' })).body.data.project;
    const archived = (await alice.agent.post(`${orgUrl}/projects`).send({ name: 'Zeta Old' })).body.data.project;
    await newTask(alice.agent, `${orgUrl}/projects/${archived.id}/tasks`, { priority: 'high' });
    await alice.agent.post(`${orgUrl}/projects/${archived.id}/archive`);

    const res = await out.agent.get(`${orgUrl}/tasks/insights`); // any member may read it

    expect(res.status).toBe(200);
    const insights = res.body.data.insights;
    expect(insights.byStatus).toEqual({ backlog: 1, todo: 1, in_progress: 1, in_review: 0, completed: 2, blocked: 1 });
    expect(insights.openByPriority).toEqual({ low: 1, medium: 1, high: 1, urgent: 1 }); // the completed urgent one is left out
    expect(insights.projectCompletion).toEqual([
      { projectId: empty.id, name: 'Analytics', key: 'ANA', total: 0, completed: 0 },
      expect.objectContaining({ name: 'DevTrack', key: 'DT', total: 6, completed: 2 }),
    ]); // archived project left out
    expect(insights.completedByDay).toHaveLength(14);
    expect(insights.completedByDay.at(-1)).toEqual({ date: new Date().toISOString().slice(0, 10), count: 1 });
    expect(insights.completedByDay.reduce((n: number, d: { count: number }) => n + d.count, 0)).toBe(1);
    expect(insights.workload).toEqual([
      { userId: dev.id, name: 'Dev', avatarUrl: null, open: 2 },
      { userId: pat.id, name: 'Pat', avatarUrl: null, open: 1 },
    ]);
    expect(insights.workloadPeople).toBe(2);
    expect(insights.unassignedOpen).toBe(1);
  });

  it('narrows to one project with ?projectId= (archived included), 404 for another organization\'s', async () => {
    const { alice, dev, orgUrl, tasks, project } = await team();
    await newTask(alice.agent, tasks, { status: 'completed' });
    const other = (await alice.agent.post(`${orgUrl}/projects`).send({ name: 'Other' })).body.data.project;
    await newTask(alice.agent, `${orgUrl}/projects/${other.id}/tasks`);
    await alice.agent.post(`${orgUrl}/projects/${other.id}/archive`);

    const one = await dev.agent.get(`${orgUrl}/tasks/insights?projectId=${other.id}`);
    expect(one.status).toBe(200);
    expect(one.body.data.insights.projectCompletion).toEqual([expect.objectContaining({ name: 'Other', total: 1, completed: 0 })]);
    expect(one.body.data.insights.byStatus.completed).toBe(0);

    const stranger = await signUp(app, 'Stranger');
    const theirOrg = await createOrg(stranger.agent, 'Elsewhere');
    expect((await stranger.agent.get(`/api/v1/organizations/${theirOrg.id}/tasks/insights?projectId=${project.id}`)).status).toBe(404);
    expect((await dev.agent.get(`${orgUrl}/tasks/insights?projectId=nope`)).status).toBe(400);
  });
});

describe('cleanup', () => {
  it('removing someone from the project unassigns their tasks there', async () => {
    const { alice, dev, tasks, task, projectUrl } = await team();
    const t = await newTask(alice.agent, tasks, { assigneeId: dev.id });

    await alice.agent.delete(`${projectUrl}/members/${dev.id}`);
    expect((await alice.agent.get(task(t.id))).body.data.task.assignee).toBeNull();
  });

  it('removing someone from the organization unassigns their tasks', async () => {
    const { alice, dev, orgUrl, tasks, task } = await team();
    const t = await newTask(alice.agent, tasks, { assigneeId: dev.id });

    expect((await alice.agent.delete(`${orgUrl}/members/${dev.id}`)).status).toBe(200);
    expect((await alice.agent.get(task(t.id))).body.data.task.assignee).toBeNull();
  });

  it('deleting a project deletes its tasks and comments, and nothing else', async () => {
    const { alice, orgUrl, tasks, task, projectUrl } = await team();
    const t = await newTask(alice.agent, tasks);
    await alice.agent.post(`${task(t.id)}/comments`).send({ body: 'hi' });

    const other = (await alice.agent.post(`${orgUrl}/projects`).send({ name: 'Other' })).body.data.project;
    await newTask(alice.agent, `${orgUrl}/projects/${other.id}/tasks`);

    await alice.agent.post(`${projectUrl}/archive`);
    expect((await alice.agent.delete(projectUrl)).status).toBe(200);

    expect(await TaskModel.countDocuments()).toBe(1);
    expect(await CommentModel.countDocuments()).toBe(0);
  });

  it('archived projects are read-only for tasks and comments', async () => {
    const { alice, tasks, task, projectUrl } = await team();
    const t = await newTask(alice.agent, tasks);
    const comment = (await alice.agent.post(`${task(t.id)}/comments`).send({ body: 'hi' })).body.data.comment;
    await alice.agent.post(`${projectUrl}/archive`);

    const writes = [
      alice.agent.patch(task(t.id)).send({ title: 'x' }),
      alice.agent.post(`${task(t.id)}/move`).send({ status: 'completed' }),
      alice.agent.delete(task(t.id)),
      alice.agent.post(`${task(t.id)}/comments`).send({ body: 'x' }),
      alice.agent.patch(`${task(t.id)}/comments/${comment.id}`).send({ body: 'x' }),
      alice.agent.delete(`${task(t.id)}/comments/${comment.id}`),
    ];
    for (const res of await Promise.all(writes)) expect(res.status).toBe(409);

    // Reading still works.
    expect((await alice.agent.get(tasks)).status).toBe(200);
    expect((await alice.agent.get(task(t.id))).status).toBe(200);
  });
});

describe('GET /tasks/insights with many people', () => {
  it('lists the top 8 by open tasks but counts everyone in workloadPeople', async () => {
    const { alice, org, orgUrl } = await team();
    const people = [];
    for (let i = 0; i < 10; i++) {
      const person = await signUp(app, `Person${i}`);
      await addMember(org.id, person.id, 'developer');
      people.push(person);
    }
    const created = await alice.agent
      .post(`${orgUrl}/projects`)
      .send({ name: 'Crowd', key: 'CRD', memberIds: people.map((p) => p.id) });
    const tasks = `${orgUrl}/projects/${created.body.data.project.id}/tasks`;
    // Person i gets i + 1 open tasks.
    for (const [i, person] of people.entries()) {
      for (let n = 0; n <= i; n++) await newTask(alice.agent, tasks, { assigneeId: person.id });
    }

    const { insights } = (await alice.agent.get(`${orgUrl}/tasks/insights`)).body.data;
    expect(insights.workload).toHaveLength(8);
    expect(insights.workload[0]).toMatchObject({ name: 'Person9', open: 10 });
    expect(insights.workloadPeople).toBe(10);
  });
});
