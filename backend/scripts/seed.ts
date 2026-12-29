/**
 * Fills a throwaway database with realistic demo data, for testing the whole app by hand or with e2e tests.
 *
 *   npm run seed                      # local MongoDB, database "devtrack_seed" (wiped first)
 *   SEED_MONGODB_URI=mongodb://127.0.0.1:27017/devtrack_demo npm run seed
 *
 * Then start the backend against the same database:
 *   MONGODB_URI=mongodb://127.0.0.1:27017/devtrack_seed npm run dev
 *
 * Safety: it NEVER uses MONGODB_URI from .env (that may be the real Atlas database), and it refuses to
 * wipe a database whose name does not contain "seed", "demo", "test" or "e2e".
 *
 * Everything is created through the real API (in-process, with supertest), so the data follows exactly
 * the same rules as data made in the app: task keys, positions, permissions, invitations.
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { InvitationModel } from '../src/models/invitation.model.js';
import { TaskModel } from '../src/models/task.model.js';
import { mailer, type EmailMessage } from '../src/utils/mailer.js';

const URI = process.env.SEED_MONGODB_URI ?? 'mongodb://127.0.0.1:27017/devtrack_seed';
const SAFE_NAME = /seed|demo|test|e2e/i;
export const SEED_PASSWORD = 'Password123';

const DAY = 24 * 60 * 60 * 1000;
/** "YYYY-MM-DD", `offset` days from today (negative = in the past). */
const day = (offset: number) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);

// --- Emails: keep invitation links instead of printing them -------------------------------------
const sentEmails: EmailMessage[] = [];
mailer.send = async (message) => {
  sentEmails.push(message);
};
function lastInviteToken(to: string): string {
  const email = sentEmails.filter((m) => m.to === to).at(-1);
  const token = email && /\/invite\/([a-f0-9]{64})/.exec(email.text)?.[1];
  if (!token) throw new Error(`No invitation email for ${to}`);
  return token;
}

// --- Small API helpers -------------------------------------------------------------------------
const app = createApp();
type Agent = ReturnType<typeof request.agent>;
type User = { key: string; name: string; email: string; id: string; agent: Agent };

async function call(agent: Agent, method: 'get' | 'post' | 'patch' | 'delete', path: string, body?: object, expected = [200, 201]) {
  const res = await agent[method](`/api/v1${path}`).send(body);
  if (!expected.includes(res.status)) {
    throw new Error(`${method.toUpperCase()} ${path} -> ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body.data;
}

async function register(key: string, name: string): Promise<User> {
  const agent = request.agent(app);
  const email = `${key}@devtrack.test`;
  const data = await call(agent, 'post', '/auth/register', { name, email, password: SEED_PASSWORD });
  return { key, name, email, id: data.user.id, agent };
}

async function inviteAndAccept(from: User, orgId: string, to: User, role: string) {
  await call(from.agent, 'post', `/organizations/${orgId}/invitations`, { email: to.email, role });
  await call(to.agent, 'post', `/invitations/${lastInviteToken(to.email)}/accept`);
}

type TaskSeed = {
  title: string;
  status: 'backlog' | 'todo' | 'in_progress' | 'in_review' | 'completed' | 'blocked';
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  assignee?: User;
  due?: number;
  labels?: string[];
  description?: string;
  by: User;
  comments?: [User, string][];
  /** Completed this many days ago (default: now, i.e. "this week"). */
  completedDaysAgo?: number;
};

async function createTasks(orgId: string, projectId: string, tasks: TaskSeed[]) {
  const created: { key: string; id: string }[] = [];
  for (const t of tasks) {
    const task = await call(t.by.agent, 'post', `/organizations/${orgId}/projects/${projectId}/tasks`, {
      title: t.title,
      status: t.status,
      priority: t.priority ?? 'medium',
      assigneeId: t.assignee?.id ?? null,
      dueDate: t.due === undefined ? null : day(t.due),
      labels: t.labels ?? [],
      description: t.description ?? '',
    });
    for (const [author, body] of t.comments ?? []) {
      await call(author.agent, 'post', `/organizations/${orgId}/tasks/${task.task.id}/comments`, { body });
    }
    if (t.completedDaysAgo) {
      // Not possible through the API (completedAt is "now"): backdate it for the "completed this week" card.
      await TaskModel.updateOne({ _id: task.task.id }, { completedAt: new Date(Date.now() - t.completedDaysAgo * DAY) });
    }
    created.push({ key: task.task.key, id: task.task.id });
  }
  return created;
}

async function main() {
  const dbName = new URL(URI).pathname.replace('/', '') || 'test';
  if (!SAFE_NAME.test(dbName)) {
    throw new Error(`Refusing to wipe database "${dbName}": its name must contain seed, demo, test or e2e.`);
  }

  await mongoose.connect(URI);
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  console.log(`Seeding ${URI} ...`);

  // --- People -----------------------------------------------------------------------------------
  const ritesh = await register('ritesh', 'Ritesh Kumar');
  const shreya = await register('shreya', 'Shreya Darji');
  const priya = await register('priya', 'Priya Mehta');
  const arjun = await register('arjun', 'Arjun Singh');
  const neha = await register('neha', 'Neha Patel');
  const omar = await register('omar', 'Omar Khan');

  // --- Organizations, roles and invitations ------------------------------------------------------
  const acme = (await call(ritesh.agent, 'post', '/organizations', { name: 'Acme Labs' })).organization;
  const globex = (await call(omar.agent, 'post', '/organizations', { name: 'Globex' })).organization;

  await inviteAndAccept(ritesh, acme.id, shreya, 'admin');
  await inviteAndAccept(ritesh, acme.id, priya, 'project_manager');
  await inviteAndAccept(shreya, acme.id, arjun, 'developer');
  await inviteAndAccept(shreya, acme.id, neha, 'developer');
  await inviteAndAccept(omar, globex.id, ritesh, 'developer');
  // Accepting made Globex Ritesh's current organization: open Acme after login instead.
  await call(ritesh.agent, 'post', `/organizations/${acme.id}/switch`);

  // Pending invitations on the Members page: one waiting, one expired.
  await call(ritesh.agent, 'post', `/organizations/${acme.id}/invitations`, { email: 'newbie@devtrack.test', role: 'developer' });
  await call(ritesh.agent, 'post', `/organizations/${acme.id}/invitations`, { email: 'late@devtrack.test', role: 'project_manager' });
  await InvitationModel.updateOne({ email: 'late@devtrack.test' }, { expiresAt: new Date(Date.now() - DAY) });

  // --- Projects ----------------------------------------------------------------------------------
  const web = (
    await call(priya.agent, 'post', `/organizations/${acme.id}/projects`, {
      name: 'Website',
      key: 'WEB',
      description: 'Public marketing site and pricing pages.',
      leadId: priya.id,
      memberIds: [ritesh.id, arjun.id, neha.id],
    })
  ).project;
  const mob = (
    await call(shreya.agent, 'post', `/organizations/${acme.id}/projects`, {
      name: 'Mobile App',
      key: 'MOB',
      description: 'React Native app for customers.',
      leadId: shreya.id,
      memberIds: [arjun.id],
    })
  ).project;
  const old = (
    await call(ritesh.agent, 'post', `/organizations/${acme.id}/projects`, {
      name: 'Old Website',
      key: 'OLD',
      description: 'Replaced by the new Website project.',
    })
  ).project;
  const portal = (
    await call(omar.agent, 'post', `/organizations/${globex.id}/projects`, {
      name: 'Globex Portal',
      key: 'GLX',
      memberIds: [ritesh.id],
    })
  ).project;

  // --- Tasks -------------------------------------------------------------------------------------
  await createTasks(acme.id, web.id, [
    { title: 'Write the pricing page copy', status: 'backlog', priority: 'low', labels: ['content'], by: priya },
    { title: 'Collect customer logos', status: 'backlog', by: priya, labels: ['content', 'design'] },
    { title: 'Design the new homepage hero', status: 'todo', priority: 'high', assignee: neha, due: 5, labels: ['design'], by: priya,
      description: 'Bold headline, product screenshot and one call to action.',
      comments: [[neha, 'I will share two options by Wednesday.'], [priya, 'Great, keep it simple.']] },
    { title: 'Set up analytics', status: 'todo', assignee: ritesh, due: -3, labels: ['devops'], by: ritesh, priority: 'urgent' },
    { title: 'Fix navbar on small screens', status: 'todo', assignee: arjun, due: 2, labels: ['frontend', 'bug'], by: neha, priority: 'high' },
    { title: 'Build the pricing section', status: 'in_progress', priority: 'high', assignee: arjun, due: 3, labels: ['frontend'], by: priya,
      comments: [[arjun, 'Started, using the new card component.']] },
    { title: 'Contact form with email', status: 'in_progress', assignee: ritesh, due: -1, labels: ['backend'], by: priya },
    { title: 'Blog list page', status: 'in_review', assignee: neha, due: 1, labels: ['frontend'], by: priya,
      comments: [[priya, 'Looks good, one small spacing fix.'], [neha, 'Fixed!']] },
    { title: 'Buy the domain name', status: 'completed', assignee: ritesh, by: ritesh, labels: ['devops'] },
    { title: 'Choose a colour palette', status: 'completed', assignee: neha, by: priya, labels: ['design'] },
    { title: 'Write the README', status: 'completed', assignee: arjun, by: arjun, completedDaysAgo: 12 },
    { title: 'Payment provider account', status: 'blocked', priority: 'urgent', assignee: priya, due: -5, labels: ['backend'], by: priya,
      description: 'Waiting for company documents from finance.' },
  ]);
  await createTasks(acme.id, mob.id, [
    { title: 'Login screen', status: 'in_progress', assignee: arjun, due: 4, labels: ['mobile'], by: shreya, priority: 'high' },
    { title: 'Push notifications', status: 'todo', assignee: shreya, by: shreya, labels: ['mobile'] },
    { title: 'App store screenshots', status: 'backlog', by: shreya, priority: 'low' },
    { title: 'Crash on Android 12', status: 'blocked', assignee: arjun, due: -2, labels: ['bug'], by: arjun, priority: 'urgent' },
    { title: 'Set up the project', status: 'completed', assignee: shreya, by: shreya },
  ]);
  await createTasks(acme.id, old.id, [
    { title: 'Old contact page', status: 'completed', by: ritesh },
    { title: 'Old blog migration', status: 'todo', by: ritesh, due: -30 },
  ]);
  await call(ritesh.agent, 'post', `/organizations/${acme.id}/projects/${old.id}/archive`);
  await createTasks(globex.id, portal.id, [
    { title: 'Customer portal login', status: 'in_progress', assignee: ritesh, due: 6, by: omar },
    { title: 'Invoice download', status: 'todo', by: omar },
  ]);

  // --- What to expect ------------------------------------------------------------------------------
  const summary = (await call(ritesh.agent, 'get', `/organizations/${acme.id}/tasks/summary`)).summary;
  console.log('\nAccounts (password for all: %s)', SEED_PASSWORD);
  console.table([
    { email: ritesh.email, 'Acme Labs': 'Owner', Globex: 'Developer' },
    { email: shreya.email, 'Acme Labs': 'Admin', Globex: '-' },
    { email: priya.email, 'Acme Labs': 'Project Manager (Website lead)', Globex: '-' },
    { email: arjun.email, 'Acme Labs': 'Developer (Website, Mobile App)', Globex: '-' },
    { email: neha.email, 'Acme Labs': 'Developer (Website)', Globex: '-' },
    { email: omar.email, 'Acme Labs': '-', Globex: 'Owner' },
  ]);
  console.log('Acme Labs projects: Website (WEB, 12 tasks), Mobile App (MOB, 5 tasks), Old Website (OLD, archived)');
  console.log('Pending invitations in Acme Labs: newbie@devtrack.test (waiting), late@devtrack.test (expired)');
  console.log(
    'Ritesh\'s dashboard in Acme Labs: open %d, overdue %d, assigned to me %d, completed this week %d',
    summary.open, summary.overdue, summary.assignedToMe, summary.completedThisWeek,
  );
  console.log(`\nDone. Start the backend with MONGODB_URI=${URI}`);
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    await mongoose.disconnect();
    process.exit(1);
  });
