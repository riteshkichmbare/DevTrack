import { describe, expect, it } from 'vitest';
import { Types } from 'mongoose';
import { createApp } from '../src/app.js';
import { CommentModel } from '../src/models/comment.model.js';
import { NotificationModel } from '../src/models/notification.model.js';
import { TaskLinkModel } from '../src/models/taskLink.model.js';
import { useTestDatabase } from './helpers/db.js';
import { addMember, createOrg, signUp } from './helpers/users.js';

const app = createApp();
useTestDatabase('taskCleanup');

/** Alice owns the org; project DT has Alice, Dev and Priya. Priya created the task. */
async function team() {
  const alice = await signUp(app, 'Alice');
  const dev = await signUp(app, 'Dev');
  const priya = await signUp(app, 'Priya');
  const org = await createOrg(alice.agent, 'Acme');
  for (const u of [dev, priya]) await addMember(org.id, u.id, 'developer');
  const orgUrl = `/api/v1/organizations/${org.id}`;
  const created = await alice.agent
    .post(`${orgUrl}/projects`)
    .send({ name: 'DevTrack', key: 'DT', memberIds: [alice.id, dev.id, priya.id] })
    .expect(201);
  const project = created.body.data.project as { id: string };
  const res = await priya.agent.post(`${orgUrl}/projects/${project.id}/tasks`).send({ title: 'Ship it' }).expect(201);
  const task = res.body.data.task as { id: string };
  return { alice, dev, priya, org, orgUrl, project, task };
}

describe('comment notifications', () => {
  it('a creator who left the organization is not told about new comments', async () => {
    const t = await team();
    await t.alice.agent.delete(`${t.orgUrl}/members/${t.priya.id}`).expect(200);
    await t.dev.agent.post(`${t.orgUrl}/tasks/${t.task.id}/comments`).send({ body: 'Any news?' }).expect(201);
    expect(await NotificationModel.countDocuments({ user: t.priya.id, type: 'task_commented' })).toBe(0);
  });

  it('a creator who is still a member is told', async () => {
    const t = await team();
    await t.dev.agent.post(`${t.orgUrl}/tasks/${t.task.id}/comments`).send({ body: 'Any news?' }).expect(201);
    expect(await NotificationModel.countDocuments({ user: t.priya.id, type: 'task_commented' })).toBe(1);
  });
});

describe('deleting tasks and projects', () => {
  const linkTo = (t: Awaited<ReturnType<typeof team>>) =>
    TaskLinkModel.create({
      organization: t.org.id,
      project: t.project.id,
      task: t.task.id,
      kind: 'pull_request',
      target: new Types.ObjectId(),
    });

  it('deleting a task removes its GitHub links', async () => {
    const t = await team();
    await linkTo(t);
    await t.alice.agent.delete(`${t.orgUrl}/tasks/${t.task.id}`).expect(200);
    expect(await TaskLinkModel.countDocuments({ task: t.task.id })).toBe(0);
  });

  it('deleting a project removes its tasks’ GitHub links', async () => {
    const t = await team();
    await linkTo(t);
    const projectUrl = `${t.orgUrl}/projects/${t.project.id}`;
    await t.alice.agent.post(`${projectUrl}/archive`).expect(200);
    await t.alice.agent.delete(projectUrl).expect(200);
    expect(await TaskLinkModel.countDocuments({ project: t.project.id })).toBe(0);
  });
});

describe('opening a task', () => {
  it('shows the newest 1000 comments, oldest first', async () => {
    const t = await team();
    const base = { organization: t.org.id, project: t.project.id, task: t.task.id, author: t.dev.id };
    await CommentModel.insertMany(Array.from({ length: 1002 }, (_, i) => ({ ...base, body: `comment ${i}` })));
    const res = await t.dev.agent.get(`${t.orgUrl}/tasks/${t.task.id}`).expect(200);
    const bodies = (res.body.data.comments as { body: string }[]).map((c) => c.body);
    expect(bodies).toHaveLength(1000);
    expect(bodies[0]).toBe('comment 2');
    expect(bodies.at(-1)).toBe('comment 1001');
  });
});
