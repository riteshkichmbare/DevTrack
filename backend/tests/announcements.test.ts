import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { createApp } from '../src/app.js';
import { AnnouncementModel } from '../src/models/announcement.model.js';
import { mailer, type EmailMessage } from '../src/utils/mailer.js';
import { useTestDatabase } from './helpers/db.js';
import { addMember, createOrg, signUp } from './helpers/users.js';

useTestDatabase('announcements');
const app = createApp();

let sendSpy: MockInstance<typeof mailer.send>;
beforeEach(() => {
  sendSpy = vi.spyOn(mailer, 'send').mockResolvedValue();
});
afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.BREVO_API_KEY;
});

type Agent = Awaited<ReturnType<typeof signUp>>['agent'];

/**
 * Acme: Olivia (owner), Adam (admin), Pam (project manager, leads Website), Dan (developer, in Website),
 * Nora (developer, not in Website). Globex: Gus (owner), a different organization.
 */
async function setup() {
  const olivia = await signUp(app, 'Olivia');
  const org = await createOrg(olivia.agent, 'Acme');
  const [adam, pam, dan, nora] = await Promise.all(['Adam', 'Pam', 'Dan', 'Nora'].map((n) => signUp(app, n)));
  await addMember(org.id, adam!.id, 'admin');
  await addMember(org.id, pam!.id, 'project_manager');
  await addMember(org.id, dan!.id, 'developer');
  await addMember(org.id, nora!.id, 'developer');
  const gus = await signUp(app, 'Gus');
  await createOrg(gus.agent, 'Globex');

  const res = await olivia.agent
    .post(`/api/v1/organizations/${org.id}/projects`)
    .send({ name: 'Website', key: 'WEB', leadId: pam!.id, memberIds: [dan!.id] });
  const project = res.body.data.project as { id: string };
  sendSpy.mockClear();
  return { olivia, adam: adam!, pam: pam!, dan: dan!, nora: nora!, gus, org, project };
}

const announce = (agent: Agent, path: string, body: object = { subject: 'Release moved', body: 'The release is now on Friday.\nPlease plan for it.' }) =>
  agent.post(`/api/v1/organizations/${path}/announcements`).send(body);

async function announcementsIn(agent: Agent) {
  const res = await agent.get('/api/v1/notifications');
  return (res.body.data.notifications as { type: string; message: string; excerpt: string; link: string }[]).filter(
    (n) => n.type === 'announcement',
  );
}

const emailTo = (email: string) => sendSpy.mock.calls.map(([m]) => m as EmailMessage).filter((m) => m.to === email);

describe('organization announcements', () => {
  it('reaches everyone in the organization except the sender, by bell and email', async () => {
    const { olivia, adam, pam, dan, nora, gus, org } = await setup();

    const res = await announce(olivia.agent, org.id);

    expect(res.status).toBe(201);
    expect(res.body.data.announcement).toMatchObject({ subject: 'Release moved', recipientCount: 4 });
    for (const person of [adam, pam, dan, nora]) {
      const [n] = await announcementsIn(person.agent);
      expect(n!.message).toBe('Olivia announced to Acme: Release moved');
      expect(n!.excerpt).toBe('The release is now on Friday.\nPlease plan for it.');
      expect(n!.link).toBe(`/app/o/${org.id}`);
      expect(emailTo(person.email)).toHaveLength(1);
    }
    expect(await announcementsIn(olivia.agent)).toHaveLength(0);
    expect(emailTo(olivia.email)).toHaveLength(0);
    expect(await announcementsIn(gus.agent)).toHaveLength(0);
    expect(emailTo(gus.email)).toHaveLength(0);
  });

  it('emails the whole message as "<name> via DevTrack" with replies to the sender', async () => {
    const { olivia, dan, org } = await setup();
    await announce(olivia.agent, org.id);

    const [email] = emailTo(dan.email);
    expect(email).toMatchObject({
      subject: '[Acme] Release moved',
      fromName: 'Olivia via DevTrack',
      replyTo: olivia.email,
    });
    expect(email!.text).toContain('The release is now on Friday.\nPlease plan for it.');
    expect(email!.html).toContain('The release is now on Friday.<br>Please plan for it.');
  });

  it('escapes HTML in the message', async () => {
    const { olivia, dan, org } = await setup();
    await announce(olivia.agent, org.id, { subject: '<b>Hi</b>', body: '<script>alert(1)</script>' });
    const [email] = emailTo(dan.email);
    expect(email!.html).not.toContain('<script>');
    expect(email!.html).toContain('&lt;script&gt;');
  });

  it('is only for owners and admins', async () => {
    const { adam, pam, dan, org } = await setup();
    expect((await announce(adam.agent, org.id)).status).toBe(201);
    expect((await announce(pam.agent, org.id)).status).toBe(403);
    expect((await announce(dan.agent, org.id)).status).toBe(403);
  });

  it('checks the subject and message', async () => {
    const { olivia, org } = await setup();
    expect((await announce(olivia.agent, org.id, { subject: '   ', body: 'x' })).status).toBe(400);
    expect((await announce(olivia.agent, org.id, { subject: 'x'.repeat(151), body: 'x' })).status).toBe(400);
    expect((await announce(olivia.agent, org.id, { subject: 'Hi', body: 'x'.repeat(5001) })).status).toBe(400);
    expect((await announce(olivia.agent, org.id, { subject: 'Hi', body: 'x', extra: 1 })).status).toBe(400);
    expect(await AnnouncementModel.countDocuments()).toBe(0);
  });

  it('allows 5 an hour per sender', async () => {
    const { olivia, org } = await setup();
    for (let i = 0; i < 5; i++) expect((await announce(olivia.agent, org.id)).status).toBe(201);
    const sixth = await announce(olivia.agent, org.id);
    expect(sixth.status).toBe(429);
    expect(sixth.body.error.code).toBe('TOO_MANY_ANNOUNCEMENTS');
  });

  it('respects the Announcements email setting (the bell still shows it)', async () => {
    const { olivia, dan, org } = await setup();
    await dan.agent.patch('/api/v1/notifications/settings').send({ email: { announcements: false } });
    await announce(olivia.agent, org.id);
    expect(emailTo(dan.email)).toHaveLength(0);
    expect(await announcementsIn(dan.agent)).toHaveLength(1);
  });

  it('keeps outsiders out', async () => {
    const { gus, org } = await setup();
    expect((await announce(gus.agent, org.id)).status).toBe(404);
  });
});

describe('project announcements', () => {
  it('reaches only the project team, sent by its lead', async () => {
    const { olivia, pam, dan, nora, org, project } = await setup();

    const res = await announce(pam.agent, `${org.id}/projects/${project.id}`);

    expect(res.status).toBe(201);
    expect(res.body.data.announcement.recipientCount).toBe(2); // Olivia (creator, member) and Dan
    const [n] = await announcementsIn(dan.agent);
    expect(n!.message).toBe('Pam announced to Website: Release moved');
    expect(n!.link).toBe(`/app/o/${org.id}/projects/${project.id}`);
    expect(await announcementsIn(olivia.agent)).toHaveLength(1);
    expect(await announcementsIn(nora.agent)).toHaveLength(0);
    expect(emailTo(dan.email)[0]).toMatchObject({ subject: '[Website] Release moved', fromName: 'Pam via DevTrack' });
  });

  it('is only for whoever manages the project', async () => {
    const { adam, dan, nora, org, project } = await setup();
    expect((await announce(adam.agent, `${org.id}/projects/${project.id}`)).status).toBe(201);
    expect((await announce(dan.agent, `${org.id}/projects/${project.id}`)).status).toBe(403);
    expect((await announce(nora.agent, `${org.id}/projects/${project.id}`)).status).toBe(403);
  });

  it('cannot go to an archived project', async () => {
    const { olivia, dan, org, project } = await setup();
    await olivia.agent.post(`/api/v1/organizations/${org.id}/projects/${project.id}/archive`);
    const res = await announce(olivia.agent, `${org.id}/projects/${project.id}`);
    expect(res.status).toBe(409);
    expect(await announcementsIn(dan.agent)).toHaveLength(0);
  });
});

describe('email sender over Brevo', () => {
  it('sends the sender name and Reply-To', async () => {
    sendSpy.mockRestore();
    process.env.BREVO_API_KEY = 'k';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }));
    await mailer.send({ to: 'a@b.c', subject: 's', text: 't', html: 'h', fromName: 'Pam "PM" <boss> via DevTrack', replyTo: 'pam@example.com' });
    const body = JSON.parse(fetchSpy.mock.calls[0]![1]!.body as string);
    expect(body.sender).toEqual({ name: 'Pam "PM" <boss> via DevTrack', email: 'no-reply@devtrack.local' });
    expect(body.replyTo).toEqual({ email: 'pam@example.com' });
  });
});
