import { describe, expect, it, vi } from 'vitest';
import { Types } from 'mongoose';
import { createApp } from '../src/app.js';
import { CommentModel } from '../src/models/comment.model.js';
import { NotificationModel } from '../src/models/notification.model.js';
import { mentionsToText, normalizeMentions } from '../src/utils/mentions.js';
import { mailer } from '../src/utils/mailer.js';
import { useTestDatabase } from './helpers/db.js';
import { addMember, createOrg, signUp } from './helpers/users.js';

const app = createApp();
useTestDatabase('mentions');

const tag = (name: string, id: string) => `@[${name}](${id})`;

/** Alice owns the org; project DT has Alice, Dev and Priya; Out is in the org but not on the project. */
async function team(taskFields: Record<string, unknown> = {}) {
  const alice = await signUp(app, 'Alice');
  const dev = await signUp(app, 'Dev');
  const priya = await signUp(app, 'Priya');
  const out = await signUp(app, 'Out');
  const org = await createOrg(alice.agent, 'Acme');
  for (const u of [dev, priya, out]) await addMember(org.id, u.id, 'developer');
  const orgUrl = `/api/v1/organizations/${org.id}`;
  const created = await alice.agent
    .post(`${orgUrl}/projects`)
    .send({ name: 'DevTrack', key: 'DT', memberIds: [alice.id, dev.id, priya.id] })
    .expect(201);
  const project = created.body.data.project as { id: string };
  const res = await alice.agent.post(`${orgUrl}/projects/${project.id}/tasks`).send({ title: 'Ship it', ...taskFields }).expect(201);
  const task = res.body.data.task as { id: string };
  const url = `${orgUrl}/tasks/${task.id}/comments`;
  return { alice, dev, priya, out, orgUrl, project, task, url };
}

const mentionsOf = (userId: string) => NotificationModel.find({ user: userId, type: 'mentioned' });

describe('mention helpers', () => {
  it('normalizeMentions keeps members with their real name and turns anything else into text', () => {
    const dev = String(new Types.ObjectId());
    const out = String(new Types.ObjectId());
    const people = new Map([[dev, 'Dev']]);
    const r = normalizeMentions(`${tag('Wrong', dev)} ${tag('Out', out)} @[broken](nope) ${tag('Dev', dev)}`, people);
    expect(r.body).toBe(`${tag('Dev', dev)} @Out @[broken](nope) ${tag('Dev', dev)}`);
    expect(r.userIds).toEqual([dev]);
  });

  it('mentionsToText shows plain names', () => {
    expect(mentionsToText(`Hi ${tag('Dev', String(new Types.ObjectId()))}!`)).toBe('Hi @Dev!');
  });
});

describe('mentions in comments', () => {
  it('mentioning a member notifies them once', async () => {
    const t = await team();
    const body = `ping ${tag('Priya', t.priya.id)} and ${tag('Priya', t.priya.id)}`;
    const res = await t.dev.agent.post(t.url).send({ body }).expect(201);
    const notes = await mentionsOf(t.priya.id);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.data!.actorName).toBe('Dev');
    expect(notes[0]!.data!.excerpt).toBe('ping @Priya and @Priya');
    const list = await t.priya.agent.get('/api/v1/notifications').expect(200);
    expect(list.body.data.notifications[0].message).toContain('Dev mentioned you on DT-1');
    expect(res.body.data.comment.body).toBe(body);
    expect((await CommentModel.findById(res.body.data.comment.id))!.body).toBe(body);
  });

  it('forged and outside mentions notify nobody and are stored as plain text', async () => {
    const t = await team();
    const res = await t.dev.agent
      .post(t.url)
      .send({ body: `${tag('Priya', t.out.id)} ${tag('Ghost', String(new Types.ObjectId()))}` })
      .expect(201);
    expect(res.body.data.comment.body).toBe('@Priya @Ghost');
    expect(await NotificationModel.countDocuments({ type: 'mentioned' })).toBe(0);
  });

  it('a forged label on a real member is replaced with their real name', async () => {
    const t = await team();
    const res = await t.dev.agent.post(t.url).send({ body: tag('Alice', t.priya.id) }).expect(201);
    expect(res.body.data.comment.body).toBe(tag('Priya', t.priya.id));
  });

  it('no self-mention', async () => {
    const t = await team();
    await t.dev.agent.post(t.url).send({ body: `note to ${tag('Dev', t.dev.id)}` }).expect(201);
    expect(await NotificationModel.countDocuments({ user: t.dev.id, type: { $in: ['mentioned', 'task_commented'] } })).toBe(0);
  });

  it('editing notifies only newly mentioned people', async () => {
    const t = await team();
    const res = await t.dev.agent.post(t.url).send({ body: `hey ${tag('Priya', t.priya.id)}` }).expect(201);
    const commentUrl = `${t.url}/${res.body.data.comment.id}`;
    const edited = `hey ${tag('Priya', t.priya.id)} and ${tag('Alice', t.alice.id)}`;
    await t.dev.agent.patch(commentUrl).send({ body: edited }).expect(200);
    expect(await mentionsOf(t.alice.id)).toHaveLength(1);
    expect(await mentionsOf(t.priya.id)).toHaveLength(1);
    await t.dev.agent.patch(commentUrl).send({ body: edited }).expect(200);
    expect(await NotificationModel.countDocuments({ type: 'mentioned' })).toBe(2);
  });

  it('a mentioned assignee gets only the mention; others see names, not tokens', async () => {
    const t0 = await team();
    // A fresh task assigned to Priya, created by Alice.
    const res = await t0.alice.agent
      .post(`${t0.orgUrl}/projects/${t0.project.id}/tasks`)
      .send({ title: 'Assigned', assigneeId: t0.priya.id })
      .expect(201);
    const url = `${t0.orgUrl}/tasks/${res.body.data.task.id}/comments`;
    await NotificationModel.deleteMany({});
    await t0.dev.agent.post(url).send({ body: `over to ${tag('Priya', t0.priya.id)}` }).expect(201);
    expect(await mentionsOf(t0.priya.id)).toHaveLength(1);
    expect(await NotificationModel.countDocuments({ user: t0.priya.id, type: 'task_commented' })).toBe(0);
    const aliceNotes = await NotificationModel.find({ user: t0.alice.id, type: 'task_commented' });
    expect(aliceNotes).toHaveLength(1);
    expect(aliceNotes[0]!.data!.excerpt).toBe('over to @Priya');
  });

  it('a mentioned assignee still gets the comment email they had before; other mentions send none', async () => {
    const t = await team();
    const res = await t.alice.agent
      .post(`${t.orgUrl}/projects/${t.project.id}/tasks`)
      .send({ title: 'Assigned', assigneeId: t.priya.id })
      .expect(201);
    const url = `${t.orgUrl}/tasks/${res.body.data.task.id}/comments`;
    const send = vi.spyOn(mailer, 'send').mockResolvedValue();
    try {
      await t.dev.agent.post(url).send({ body: `over to ${tag('Priya', t.priya.id)}` }).expect(201);
      await t.dev.agent.post(t.url).send({ body: `fyi ${tag('Priya', t.priya.id)}` }).expect(201); // Priya isn't on t.task
      await new Promise((r) => setTimeout(r, 50)); // emails go out in the background
      const toPriya = send.mock.calls.filter(([m]) => m.to === t.priya.email);
      expect(toPriya).toHaveLength(1);
      expect(toPriya[0]![0].subject).toContain('Dev mentioned you on DT-2');
    } finally {
      send.mockRestore();
    }
  });

  it('a body that grows past 5000 characters once names are filled in is rejected', async () => {
    const t = await team();
    const one = tag('P', t.priya.id); // 29 characters; with the real name "Priya" it's 33
    const body = Array.from({ length: Math.floor(5000 / (one.length + 1)) }, () => one).join(' ');
    expect(body.length).toBeLessThanOrEqual(5000);
    await t.dev.agent.post(t.url).send({ body }).expect(400);
    expect(await CommentModel.countDocuments({})).toBe(0);
  });
});
