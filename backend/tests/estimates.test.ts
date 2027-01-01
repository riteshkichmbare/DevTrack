import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { TaskModel } from '../src/models/task.model.js';
import { useTestDatabase } from './helpers/db.js';
import { addMember, createOrg, signUp } from './helpers/users.js';

const app = createApp();
useTestDatabase('estimates');

/** Alice owns the org; project DT has Dev as a member. */
async function team() {
  const alice = await signUp(app, 'Alice');
  const dev = await signUp(app, 'Dev');
  const org = await createOrg(alice.agent, 'Acme');
  await addMember(org.id, dev.id, 'developer');
  const orgUrl = `/api/v1/organizations/${org.id}`;
  const created = await alice.agent.post(`${orgUrl}/projects`).send({ name: 'DevTrack', key: 'DT', memberIds: [dev.id] }).expect(201);
  const project = created.body.data.project as { id: string };
  const tasksUrl = `${orgUrl}/projects/${project.id}/tasks`;
  const create = async (fields: Record<string, unknown>) =>
    (await dev.agent.post(tasksUrl).send({ title: 'Task', ...fields }).expect(201)).body.data.task as { id: string; points: number | null };
  const insights = async () => (await dev.agent.get(`${orgUrl}/tasks/insights?projectId=${project.id}`).expect(200)).body.data.insights;
  return { alice, dev, orgUrl, project, create, insights };
}

describe('estimates', () => {
  it('sets, changes and clears points', async () => {
    const t = await team();
    const task = await t.create({ points: 3 });
    expect(task.points).toBe(3);
    let res = await t.dev.agent.patch(`${t.orgUrl}/tasks/${task.id}`).send({ points: 5 }).expect(200);
    expect(res.body.data.task.points).toBe(5);
    res = await t.dev.agent.patch(`${t.orgUrl}/tasks/${task.id}`).send({ points: null }).expect(200);
    expect(res.body.data.task.points).toBeNull();
    expect((await t.create({})).points).toBeNull();
  });

  it('rejects points outside the scale', async () => {
    const t = await team();
    const task = await t.create({});
    for (const points of [4, '5', 0, -1]) {
      const res = await t.dev.agent.patch(`${t.orgUrl}/tasks/${task.id}`).send({ points }).expect(400);
      expect(JSON.stringify(res.body)).toContain('1, 2, 3, 5, 8, 13');
    }
  });

  it('records one history line per real change', async () => {
    const t = await team();
    const task = await t.create({});
    for (const points of [3, 5, 5]) await t.dev.agent.patch(`${t.orgUrl}/tasks/${task.id}`).send({ points }).expect(200);
    const detail = await t.dev.agent.get(`${t.orgUrl}/tasks/${task.id}`).expect(200);
    const lines = (detail.body.data.activity as { type: string; from: string | null; to: string | null }[])
      .filter((a) => a.type === 'points')
      .map(({ from, to }) => ({ from, to }));
    expect(lines).toEqual([
      { from: null, to: '3' },
      { from: '3', to: '5' },
    ]);
  });

  it('velocity sums points of tasks completed per week', async () => {
    const t = await team();
    // Dates relative to Monday 00:00 UTC of this week (the last bar).
    const now = new Date();
    const monday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 6) % 7));
    const day = 86_400_000;
    const iso = (ms: number) => new Date(ms).toISOString();
    const done = async (points: number | null, completedAt: number) => {
      const task = await t.create({ points });
      await TaskModel.updateOne({ _id: task.id }, { status: 'completed', completedAt: new Date(completedAt) });
    };
    await done(5, monday + 60_000); // this week
    await done(3, monday - 60_000); // Sunday 23:59: last week
    await done(8, monday - 8 * 7 * day); // older than 8 weeks
    await done(null, monday + 60_000); // no estimate
    await t.create({ points: 2 }); // open (e.g. reopened)

    const data = await t.insights();
    const velocity = data.velocity as { weekStart: string; points: number; tasks: number }[];
    expect(velocity).toHaveLength(8);
    expect(velocity[0]!.weekStart).toBe(iso(monday - 7 * 7 * day).slice(0, 10));
    expect(velocity[7]).toEqual({ weekStart: iso(monday).slice(0, 10), points: 5, tasks: 1 });
    expect(velocity[6]).toEqual({ weekStart: iso(monday - 7 * day).slice(0, 10), points: 3, tasks: 1 });
    expect(velocity.slice(0, 6).every((w) => w.points === 0 && w.tasks === 0)).toBe(true);
    expect(new Date(`${velocity[7]!.weekStart}T00:00:00Z`).getUTCDay()).toBe(1); // a Monday
    expect(data.estimates).toEqual({ everEstimated: true, openPoints: 2, openEstimated: 1, openTotal: 1 });
  });

  it('a project without estimates reports everEstimated false', async () => {
    const t = await team();
    await t.create({});
    const data = await t.insights();
    expect(data.estimates).toEqual({ everEstimated: false, openPoints: 0, openEstimated: 0, openTotal: 1 });
    expect((data.velocity as { points: number }[]).every((w) => w.points === 0)).toBe(true);
  });
});
