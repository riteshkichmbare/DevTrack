import { describe, expect, it, vi } from 'vitest';
import type request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../src/app.js';
import { ActivityModel } from '../src/models/activity.model.js';
import { TaskModel } from '../src/models/task.model.js';
import { useTestDatabase } from './helpers/db.js';
import { addMember, createOrg, signUp } from './helpers/users.js';

const app = createApp();
useTestDatabase('checklist');

type Agent = ReturnType<typeof request.agent>;
type Item = { id: string; text: string; done: boolean; doneBy: { name: string } | null; doneAt: string | null };

/** Alice owns the org; project DT has Dev as a member; Out is in the org but not on the project. */
async function team() {
  const alice = await signUp(app, 'Alice');
  const dev = await signUp(app, 'Dev');
  const out = await signUp(app, 'Out');
  const org = await createOrg(alice.agent, 'Acme');
  await addMember(org.id, dev.id, 'developer');
  await addMember(org.id, out.id, 'developer');
  const orgUrl = `/api/v1/organizations/${org.id}`;
  const created = await alice.agent.post(`${orgUrl}/projects`).send({ name: 'DevTrack', key: 'DT', memberIds: [dev.id] });
  const project = created.body.data.project as { id: string };
  const res = await alice.agent.post(`${orgUrl}/projects/${project.id}/tasks`).send({ title: 'Ship it' });
  const task = res.body.data.task as { id: string };
  const url = `${orgUrl}/tasks/${task.id}/checklist`;
  return { alice, dev, out, orgUrl, project, task, url };
}

async function add(agent: Agent, url: string, text: string) {
  const res = await agent.post(url).send({ text });
  if (res.status !== 201) throw new Error(`add failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.task.checklist as Item[];
}

describe('checklists', () => {
  it('adds items in order and returns them on the task', async () => {
    const t = await team();
    await add(t.dev.agent, t.url, 'Design');
    const list = await add(t.dev.agent, t.url, '  Build  ');
    expect(list.map((i) => [i.text, i.done])).toEqual([['Design', false], ['Build', false]]);
    const task = await t.alice.agent.get(`${t.orgUrl}/tasks/${t.task.id}`).expect(200);
    expect(task.body.data.task.checklist).toHaveLength(2);
  });

  it('rejects empty and overlong text', async () => {
    const t = await team();
    await t.dev.agent.post(t.url).send({ text: '   ' }).expect(400);
    await t.dev.agent.post(t.url).send({ text: 'x'.repeat(301) }).expect(400);
  });

  it('ticks and unticks, recording who', async () => {
    const t = await team();
    const [item] = await add(t.dev.agent, t.url, 'Design');
    let res = await t.dev.agent.patch(`${t.url}/${item!.id}`).send({ done: true }).expect(200);
    expect(res.body.data.task.checklist[0]).toMatchObject({ done: true, doneBy: { name: 'Dev' } });
    expect(res.body.data.task.checklist[0].doneAt).toBeTruthy();
    res = await t.dev.agent.patch(`${t.url}/${item!.id}`).send({ done: false }).expect(200);
    expect(res.body.data.task.checklist[0]).toMatchObject({ done: false, doneBy: null, doneAt: null });
  });

  it('ticking records one history line; ticking again records none', async () => {
    const t = await team();
    const [item] = await add(t.dev.agent, t.url, 'Write tests');
    await t.dev.agent.patch(`${t.url}/${item!.id}`).send({ done: true }).expect(200);
    await t.dev.agent.patch(`${t.url}/${item!.id}`).send({ done: true }).expect(200);
    const lines = await ActivityModel.find({ task: t.task.id, type: 'checklist_done' });
    expect(lines).toHaveLength(1);
    expect(lines[0]!.to).toBe('Write tests');
  });

  it('two ticks at once both stick', async () => {
    const t = await team();
    await add(t.dev.agent, t.url, 'A');
    const [a, b] = await add(t.dev.agent, t.url, 'B');
    await Promise.all([
      t.dev.agent.patch(`${t.url}/${a!.id}`).send({ done: true }),
      t.alice.agent.patch(`${t.url}/${b!.id}`).send({ done: true }),
    ]);
    const task = await TaskModel.findById(t.task.id);
    expect(task!.checklist.map((i) => i.done)).toEqual([true, true]);
  });

  it('stops at 50 items, even when adds race', async () => {
    const t = await team();
    await TaskModel.updateOne(
      { _id: t.task.id },
      { $set: { checklist: Array.from({ length: 49 }, (_, i) => ({ text: `item ${i}`, done: false })) } },
    );
    const results = await Promise.all([1, 2, 3].map((n) => t.dev.agent.post(t.url).send({ text: `race ${n}` })));
    expect(results.map((r) => r.status).sort()).toEqual([201, 400, 400]);
    expect((await TaskModel.findById(t.task.id))!.checklist).toHaveLength(50);
  });

  it('edits and deletes an item', async () => {
    const t = await team();
    await add(t.dev.agent, t.url, 'Old');
    const [first, second] = await add(t.dev.agent, t.url, 'Keep');
    let res = await t.dev.agent.patch(`${t.url}/${first!.id}`).send({ text: 'New' }).expect(200);
    expect(res.body.data.task.checklist[0].text).toBe('New');
    res = await t.dev.agent.delete(`${t.url}/${first!.id}`).expect(200);
    expect(res.body.data.task.checklist.map((i: Item) => i.id)).toEqual([second!.id]);
  });

  it('reorders only with the exact set of ids', async () => {
    const t = await team();
    await add(t.dev.agent, t.url, 'A');
    await add(t.dev.agent, t.url, 'B');
    const [a, b, c] = await add(t.dev.agent, t.url, 'C');
    const res = await t.dev.agent.put(`${t.url}/order`).send({ itemIds: [c!.id, a!.id, b!.id] }).expect(200);
    expect(res.body.data.task.checklist.map((i: Item) => i.text)).toEqual(['C', 'A', 'B']);
    for (const itemIds of [[c!.id, a!.id], [c!.id, a!.id, b!.id, String(new Types.ObjectId())], [c!.id, a!.id, a!.id]]) {
      await t.dev.agent.put(`${t.url}/order`).send({ itemIds }).expect(400);
    }
    expect((await TaskModel.findById(t.task.id))!.checklist.map((i) => i.text)).toEqual(['C', 'A', 'B']);
  });

  it("a reorder keeps a teammate's tick that lands while it is saving", async () => {
    const t = await team();
    await add(t.dev.agent, t.url, 'A');
    const [a, b] = await add(t.dev.agent, t.url, 'B');
    // Alice ticks A just after the reorder has read the checklist and before it writes.
    const realFindOne = TaskModel.findOne.bind(TaskModel);
    const spy = vi.spyOn(TaskModel, 'findOne').mockImplementation(((...args: Parameters<typeof realFindOne>) => {
      const query = realFindOne(...args);
      const realSelect = query.select.bind(query);
      query.select = ((fields: string) => {
        if (fields !== 'checklist') return realSelect(fields);
        return realSelect(fields).then(async (doc: unknown) => {
          await t.alice.agent.patch(`${t.url}/${a!.id}`).send({ done: true }).expect(200);
          return doc;
        });
      }) as never;
      return query;
    }) as never);
    try {
      await t.dev.agent.put(`${t.url}/order`).send({ itemIds: [b!.id, a!.id] }).expect(200);
    } finally {
      spy.mockRestore();
    }
    const saved = (await TaskModel.findById(t.task.id))!.checklist;
    expect(saved.map((i) => [i.text, i.done])).toEqual([['B', false], ['A', true]]);
  });

  it('an item id from another task is 404', async () => {
    const t = await team();
    const other = await t.alice.agent.post(`${t.orgUrl}/projects/${t.project.id}/tasks`).send({ title: 'Other' });
    const otherUrl = `${t.orgUrl}/tasks/${other.body.data.task.id}/checklist`;
    const [foreign] = await add(t.dev.agent, otherUrl, 'Not yours');
    await t.dev.agent.patch(`${t.url}/${foreign!.id}`).send({ done: true }).expect(404);
    await t.dev.agent.delete(`${t.url}/${foreign!.id}`).expect(404);
    expect((await TaskModel.findById(other.body.data.task.id))!.checklist[0]!.done).toBe(false);
  });

  it("people outside the project can't change it", async () => {
    const t = await team();
    await t.out.agent.post(t.url).send({ text: 'Sneaky' }).expect(403);
  });
});
