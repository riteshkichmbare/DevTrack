import { describe, expect, it } from 'vitest';
import type request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../src/app.js';
import { ActivityModel } from '../src/models/activity.model.js';
import { UserModel } from '../src/models/user.model.js';
import { linkMentionedTasks } from '../src/utils/taskKeys.js';
import { useTestDatabase } from './helpers/db.js';
import { addMember, createOrg, signUp } from './helpers/users.js';

const app = createApp();
useTestDatabase('activity');

type Agent = ReturnType<typeof request.agent>;
type ActivityJson = { id: string; type: string; from: string | null; to: string | null; actor: { name: string } | null; createdAt: string };

/** Alice owns the org; project DT has Dev as a member. */
async function team() {
  const alice = await signUp(app, 'Alice');
  const dev = await signUp(app, 'Dev');
  const org = await createOrg(alice.agent, 'Acme');
  await addMember(org.id, dev.id, 'developer');
  const orgUrl = `/api/v1/organizations/${org.id}`;
  const created = await alice.agent.post(`${orgUrl}/projects`).send({ name: 'DevTrack', key: 'DT', memberIds: [dev.id] });
  const project = created.body.data.project as { id: string };
  return { alice, dev, org, orgUrl, project, tasks: `${orgUrl}/projects/${project.id}/tasks`, task: (id: string) => `${orgUrl}/tasks/${id}` };
}

async function newTask(agent: Agent, url: string, body: Record<string, unknown> = {}) {
  const res = await agent.post(url).send({ title: 'A task', ...body });
  if (res.status !== 201) throw new Error(`create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.task as { id: string };
}

async function activity(agent: Agent, url: string) {
  const res = await agent.get(url).expect(200);
  return { list: res.body.data.activity as ActivityJson[], total: res.body.data.activityTotal as number };
}

describe('task activity', () => {
  it('records who created the task', async () => {
    const t = await team();
    const task = await newTask(t.alice.agent, t.tasks);
    const { list } = await activity(t.alice.agent, t.task(task.id));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ type: 'created', actor: { name: 'Alice' } });
  });

  it('records each changed field once, in order', async () => {
    const t = await team();
    const task = await newTask(t.alice.agent, t.tasks);
    await t.alice.agent.patch(t.task(task.id)).send({ status: 'in_progress', priority: 'high', title: 'New' }).expect(200);
    const { list } = await activity(t.alice.agent, t.task(task.id));
    expect(list.map((a) => a.type)).toEqual(['created', 'status', 'priority', 'title']);
    expect(list[1]).toMatchObject({ from: 'To Do', to: 'In Progress' });
    expect(list[3]).toMatchObject({ from: 'A task', to: 'New' });
  });

  it('records nothing for unchanged values', async () => {
    const t = await team();
    const task = await newTask(t.alice.agent, t.tasks, { labels: ['ui', 'bug'] });
    await t.alice.agent.patch(t.task(task.id)).send({ title: 'A task', labels: ['ui', 'bug'] }).expect(200);
    expect((await activity(t.alice.agent, t.task(task.id))).list).toHaveLength(1);
  });

  it('a move within the same column records nothing; to another column records status', async () => {
    const t = await team();
    const task = await newTask(t.alice.agent, t.tasks);
    await t.alice.agent.post(`${t.task(task.id)}/move`).send({ status: 'todo' }).expect(200);
    expect((await activity(t.alice.agent, t.task(task.id))).list).toHaveLength(1);
    await t.alice.agent.post(`${t.task(task.id)}/move`).send({ status: 'in_review' }).expect(200);
    const { list } = await activity(t.alice.agent, t.task(task.id));
    expect(list.map((a) => a.type)).toEqual(['created', 'status']);
    expect(list[1]).toMatchObject({ from: 'To Do', to: 'In Review' });
  });

  it('assignee shows names; due date shows the day; description hides its text', async () => {
    const t = await team();
    const task = await newTask(t.alice.agent, t.tasks);
    await t.alice.agent.patch(t.task(task.id)).send({ assigneeId: t.dev.id, dueDate: '2027-02-03', description: 'secret plan' }).expect(200);
    const { list } = await activity(t.alice.agent, t.task(task.id));
    const by = (type: string) => list.find((a) => a.type === type)!;
    expect(by('assignee')).toMatchObject({ from: null, to: 'Dev' });
    expect(by('due_date')).toMatchObject({ from: null, to: '2027-02-03' });
    expect(by('description')).toMatchObject({ from: null, to: null });
    expect(JSON.stringify(list)).not.toContain('secret plan');
  });

  it('linking a pull request records github_linked once', async () => {
    const t = await team();
    const task = await newTask(t.alice.agent, t.tasks);
    const target = new Types.ObjectId();
    await linkMentionedTasks(new Types.ObjectId(t.org.id), 'pull_request', target, ['Fix DT-1'], 'PR #12 Fix navbar');
    await linkMentionedTasks(new Types.ObjectId(t.org.id), 'pull_request', target, ['Fix DT-1'], 'PR #12 Fix navbar');
    const { list } = await activity(t.alice.agent, t.task(task.id));
    expect(list.filter((a) => a.type === 'github_linked')).toEqual([expect.objectContaining({ to: 'PR #12 Fix navbar', actor: null })]);
  });

  it('activity is deleted with the task', async () => {
    const t = await team();
    const task = await newTask(t.alice.agent, t.tasks);
    await t.alice.agent.delete(t.task(task.id)).expect(200);
    expect(await ActivityModel.countDocuments({ task: task.id })).toBe(0);
  });

  it('keeps the actor name after they leave the organization', async () => {
    const t = await team();
    const task = await newTask(t.alice.agent, t.tasks);
    await t.dev.agent.patch(t.task(task.id)).send({ priority: 'urgent' }).expect(200);
    await t.alice.agent.delete(`${t.orgUrl}/members/${t.dev.id}`).expect(200);
    const { list } = await activity(t.alice.agent, t.task(task.id));
    expect(list.find((a) => a.type === 'priority')?.actor?.name).toBe('Dev');
  });

  it('the history line exists as soon as the change is answered', async () => {
    const t = await team();
    const task = await newTask(t.alice.agent, t.tasks);
    await t.alice.agent.patch(t.task(task.id)).send({ assigneeId: t.dev.id }).expect(200);
    expect(await ActivityModel.countDocuments({ task: task.id, type: 'assignee' })).toBe(1);
  });

  it('shows the name stored at the time, even after the person renames themselves', async () => {
    const t = await team();
    const task = await newTask(t.alice.agent, t.tasks);
    await t.dev.agent.patch(t.task(task.id)).send({ priority: 'urgent' }).expect(200);
    await UserModel.updateOne({ _id: t.dev.id }, { $set: { name: 'Devon' } });
    const { list } = await activity(t.alice.agent, t.task(task.id));
    expect(list.find((a) => a.type === 'priority')?.actor?.name).toBe('Dev');
  });

  it('records a reassignment between two people with the same name', async () => {
    const t = await team();
    const twin = await signUp(app, 'Twin');
    await addMember(t.org.id, twin.id, 'developer');
    await UserModel.updateOne({ _id: twin.id }, { $set: { name: 'Dev' } });
    await t.alice.agent.post(`${t.orgUrl}/projects/${t.project.id}/members`).send({ userId: twin.id }).expect((r) => expect(r.status).toBeLessThan(300));
    const task = await newTask(t.alice.agent, t.tasks, { assigneeId: t.dev.id });
    await t.alice.agent.patch(t.task(task.id)).send({ assigneeId: twin.id }).expect(200);
    const { list } = await activity(t.alice.agent, t.task(task.id));
    expect(list.filter((a) => a.type === 'assignee')).toHaveLength(1);
  });

  it('returns the newest 200 and the total', async () => {
    const t = await team();
    const task = await newTask(t.alice.agent, t.tasks);
    const base = Date.now() - 1_000_000;
    await ActivityModel.insertMany(
      Array.from({ length: 250 }, (_, i) => ({
        organization: t.org.id, project: t.project.id, task: task.id, actor: null, actorName: 'Bot',
        type: 'title', from: `t${i}`, to: `t${i + 1}`, createdAt: new Date(base + i * 1000),
      })),
    );
    await t.alice.agent.patch(t.task(task.id)).send({ priority: 'low' }).expect(200);
    const { list, total } = await activity(t.alice.agent, t.task(task.id));
    expect(list).toHaveLength(200);
    expect(total).toBe(252);
    expect(list[list.length - 1]!.type).toBe('priority');
  });
});
