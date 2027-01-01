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
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { InvitationModel } from '../src/models/invitation.model.js';
import { TaskModel } from '../src/models/task.model.js';
import { ProjectModel } from '../src/models/project.model.js';
import { CommitModel } from '../src/models/commit.model.js';
import { PullRequestModel } from '../src/models/pullRequest.model.js';
import { RepositoryModel } from '../src/models/repository.model.js';
import { TaskLinkModel } from '../src/models/taskLink.model.js';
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

/** Estimates for the demo: most tasks get story points, a few are left unestimated. */
const POINTS_CYCLE = [3, 5, 2, null, 8, 1, 3, 13, 5, 2] as const;
let seeded = 0;

async function createTasks(orgId: string, projectId: string, tasks: TaskSeed[]) {
  const created: { key: string; id: string }[] = [];
  for (const t of tasks) {
    const task = await call(t.by.agent, 'post', `/organizations/${orgId}/projects/${projectId}/tasks`, {
      title: t.title,
      status: t.status,
      priority: t.priority ?? 'medium',
      points: POINTS_CYCLE[seeded++ % POINTS_CYCLE.length],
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
  const kabir = await register('kabir', 'Kabir Rao');
  const ananya = await register('ananya', 'Ananya Iyer');

  // --- Organizations, roles and invitations ------------------------------------------------------
  const acme = (await call(ritesh.agent, 'post', '/organizations', { name: 'Acme Labs' })).organization;
  const globex = (await call(omar.agent, 'post', '/organizations', { name: 'Globex' })).organization;

  await inviteAndAccept(ritesh, acme.id, shreya, 'admin');
  await inviteAndAccept(ritesh, acme.id, priya, 'project_manager');
  await inviteAndAccept(shreya, acme.id, arjun, 'developer');
  await inviteAndAccept(shreya, acme.id, neha, 'developer');
  await inviteAndAccept(shreya, acme.id, kabir, 'developer');
  await inviteAndAccept(shreya, acme.id, ananya, 'developer');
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

  // --- Richer demo data: more people, projects and two weeks of finished work ----------------------
  // Added on top of the data above (which e2e tests rely on), so the dashboard charts have shape:
  // "completed per day" spread over the last 14 days, a fuller workload list and project progress.
  for (const [project, people] of [[web, [kabir, ananya]], [mob, [neha, ananya]]] as const) {
    for (const person of people) {
      await call(project === web ? priya.agent : shreya.agent, 'post', `/organizations/${acme.id}/projects/${project.id}/members`, { userId: person.id });
    }
  }

  const api = (
    await call(shreya.agent, 'post', `/organizations/${acme.id}/projects`, {
      name: 'API Platform',
      key: 'API',
      description: 'Public REST API, webhooks and developer docs for partners.',
      leadId: shreya.id,
      memberIds: [ritesh.id, kabir.id, arjun.id, ananya.id],
    })
  ).project;
  const ds = (
    await call(priya.agent, 'post', `/organizations/${acme.id}/projects`, {
      name: 'Design System',
      key: 'DS',
      description: 'Shared components, colours and type for every Acme product.',
      leadId: priya.id,
      memberIds: [neha.id, kabir.id],
    })
  ).project;

  await createTasks(acme.id, web.id, [
    { title: 'Testimonials carousel', status: 'todo', assignee: kabir, due: 7, labels: ['frontend'], by: priya },
    { title: 'Cross-browser test of the homepage', status: 'todo', assignee: ananya, due: 4, labels: ['qa'], by: priya, priority: 'high',
      description: 'Chrome, Safari, Firefox and Edge, on desktop and phone.' },
    { title: 'SEO meta tags and sitemap', status: 'in_progress', assignee: kabir, due: 2, labels: ['frontend', 'seo'], by: priya,
      comments: [[kabir, 'Sitemap is generated on build now.'], [priya, 'Nice. Add Open Graph images too?'], [kabir, 'On it.']] },
    { title: 'Cookie consent banner', status: 'in_review', assignee: arjun, due: 0, labels: ['frontend', 'legal'], by: priya },
    { title: 'Compress hero images', status: 'completed', assignee: kabir, by: kabir, labels: ['performance'], completedDaysAgo: 1 },
    { title: 'Footer links and social icons', status: 'completed', assignee: neha, by: priya, labels: ['frontend'], completedDaysAgo: 2 },
    { title: 'Accessibility pass on forms', status: 'completed', assignee: ananya, by: priya, labels: ['qa', 'a11y'], completedDaysAgo: 3,
      comments: [[ananya, 'All inputs have labels and focus rings now.']] },
    { title: 'Set up preview deploys', status: 'completed', assignee: ritesh, by: ritesh, labels: ['devops'], completedDaysAgo: 4 },
    { title: 'Homepage wireframes', status: 'completed', assignee: neha, by: priya, labels: ['design'], completedDaysAgo: 6 },
    { title: 'Pick the font pairing', status: 'completed', assignee: neha, by: priya, labels: ['design'], completedDaysAgo: 9 },
    { title: 'Site map and page list', status: 'completed', assignee: priya, by: priya, labels: ['planning'], completedDaysAgo: 10 },
    { title: 'Competitor review', status: 'completed', assignee: priya, by: priya, labels: ['planning'], completedDaysAgo: 13 },
  ]);
  await createTasks(acme.id, mob.id, [
    { title: 'Onboarding carousel', status: 'todo', assignee: neha, due: 6, labels: ['mobile', 'design'], by: shreya },
    { title: 'Offline mode for the task list', status: 'backlog', priority: 'high', labels: ['mobile'], by: shreya,
      description: 'Cache the last synced list and queue edits until the phone is back online.' },
    { title: 'Smoke tests on real devices', status: 'in_progress', assignee: ananya, due: 3, labels: ['qa', 'mobile'], by: shreya },
    { title: 'Dark mode', status: 'in_review', assignee: arjun, due: 1, labels: ['mobile', 'design'], by: shreya,
      comments: [[shreya, 'Contrast on the cards is a bit low.'], [arjun, 'Bumped it, please check again.']] },
    { title: 'Splash screen and app icon', status: 'completed', assignee: neha, by: shreya, labels: ['design'], completedDaysAgo: 1 },
    { title: 'Navigation structure', status: 'completed', assignee: arjun, by: shreya, labels: ['mobile'], completedDaysAgo: 5 },
    { title: 'Choose the state library', status: 'completed', assignee: shreya, by: shreya, completedDaysAgo: 7 },
    { title: 'CI build for Android and iOS', status: 'completed', assignee: arjun, by: shreya, labels: ['devops'], completedDaysAgo: 11 },
  ]);
  await createTasks(acme.id, api.id, [
    { title: 'Rate limiting per API key', status: 'todo', priority: 'high', assignee: kabir, due: 5, labels: ['backend', 'security'], by: shreya },
    { title: 'Webhook retries with backoff', status: 'todo', assignee: ritesh, due: 8, labels: ['backend'], by: shreya },
    { title: 'Postman collection', status: 'backlog', priority: 'low', labels: ['docs'], by: shreya },
    { title: 'Versioning strategy (v1, v2)', status: 'backlog', labels: ['planning'], by: shreya },
    { title: 'API keys page in settings', status: 'in_progress', assignee: arjun, due: 2, labels: ['frontend'], by: shreya,
      comments: [[arjun, 'Create and revoke are done, copy-to-clipboard next.']] },
    { title: 'OpenAPI spec for tasks endpoints', status: 'in_progress', assignee: kabir, due: 4, labels: ['docs', 'backend'], by: shreya },
    { title: 'Pagination on list endpoints', status: 'in_review', assignee: ritesh, due: 0, labels: ['backend'], by: shreya,
      comments: [[shreya, 'Cursor-based, nice. Can we cap the limit at 100?'], [ritesh, 'Done, and documented.']] },
    { title: 'Load test the tasks API', status: 'blocked', priority: 'high', assignee: ananya, due: -1, labels: ['qa', 'performance'], by: shreya,
      description: 'Waiting for the staging database to be resized.' },
    { title: 'Auth with API keys', status: 'completed', assignee: ritesh, by: shreya, labels: ['backend', 'security'], completedDaysAgo: 2 },
    { title: 'Error response format', status: 'completed', assignee: kabir, by: shreya, labels: ['backend'], completedDaysAgo: 3 },
    { title: 'Health check endpoint', status: 'completed', assignee: kabir, by: kabir, labels: ['devops'], completedDaysAgo: 4 },
    { title: 'Docs site skeleton', status: 'completed', assignee: ananya, by: shreya, labels: ['docs'], completedDaysAgo: 6 },
    { title: 'Request logging', status: 'completed', assignee: ritesh, by: ritesh, labels: ['devops'], completedDaysAgo: 8 },
    { title: 'Choose the API style guide', status: 'completed', assignee: shreya, by: shreya, labels: ['planning'], completedDaysAgo: 10 },
    { title: 'Write the API proposal', status: 'completed', assignee: shreya, by: shreya, labels: ['planning'], completedDaysAgo: 12 },
  ]);
  await createTasks(acme.id, ds.id, [
    { title: 'Button component', status: 'completed', assignee: neha, by: priya, labels: ['components'], completedDaysAgo: 3 },
    { title: 'Colour tokens', status: 'completed', assignee: neha, by: priya, labels: ['tokens'], completedDaysAgo: 5 },
    { title: 'Type scale', status: 'completed', assignee: kabir, by: priya, labels: ['tokens'], completedDaysAgo: 9 },
    { title: 'Input and select components', status: 'in_progress', assignee: kabir, due: 3, labels: ['components'], by: priya },
    { title: 'Dialog component', status: 'todo', assignee: neha, due: 9, labels: ['components'], by: priya },
    { title: 'Storybook docs', status: 'todo', priority: 'low', labels: ['docs'], by: priya },
  ]);

  // Announcements, so the notification bell has news as well as task updates.
  await call(shreya.agent, 'post', `/organizations/${acme.id}/announcements`, {
    subject: 'Sprint review on Friday at 4 pm',
    body: 'Bring one thing you shipped this sprint and one thing that slowed you down. Snacks are on us!',
  });
  await call(priya.agent, 'post', `/organizations/${acme.id}/projects/${web.id}/announcements`, {
    subject: 'Website launch moved to next Monday',
    body: 'We are waiting on the payment provider. Please keep pricing work in review until then.',
  });

  // --- GitHub activity linked to tasks (what webhooks would store), for the task panel ------------
  // No URLs: the demo must never link to a real GitHub account that happens to have these names.
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3600 * 1000);
  const [webRepo, apiRepo] = await RepositoryModel.create([
    { githubId: 900001, installationId: 990001, organization: acme.id, name: 'website', fullName: 'acme-labs/website', defaultBranch: 'main' },
    { githubId: 900002, installationId: 990001, organization: acme.id, name: 'api', fullName: 'acme-labs/api', defaultBranch: 'main' },
  ]);
  const taskByTitle = async (title: string) => {
    const task = (await TaskModel.findOne({ organization: acme.id, title }))!;
    const project = (await ProjectModel.findById(task.project).select('key'))!;
    return Object.assign(task, { key: `${project.key}-${task.number}` });
  };
  let prNumber = 40;
  const sha = () => randomBytes(20).toString('hex');
  async function linkActivity(
    title: string,
    repo: typeof webRepo,
    prs: { title: string; state: 'open' | 'closed'; merged?: boolean; draft?: boolean; review?: 'approved' | 'changes_requested'; author: string; branch: string; hours: number }[],
    commits: { message: string; author: string; name: string; hours: number }[],
  ) {
    const task = await taskByTitle(title);
    for (const pr of prs) {
      const doc = await PullRequestModel.create({
        organization: acme.id, repository: repo!._id, githubId: 800000 + prNumber, number: ++prNumber,
        title: `${task.key}: ${pr.title}`, state: pr.state, draft: pr.draft ?? false, merged: pr.merged ?? false,
        mergedAt: pr.merged ? hoursAgo(pr.hours) : null, openedAt: hoursAgo(pr.hours + 20), authorLogin: pr.author,
        headRef: pr.branch.replace(/[A-Z]+-\d+/, task.key), baseRef: 'main', reviewDecision: pr.review ?? 'none',
        reviews: pr.review ? [{ login: 'shreyadarji', state: pr.review, submittedAt: hoursAgo(pr.hours + 2) }] : [],
        githubUpdatedAt: hoursAgo(pr.hours),
      });
      await TaskLinkModel.create({ organization: acme.id, project: task.project, task: task._id, kind: 'pull_request', target: doc._id });
    }
    for (const c of commits) {
      const doc = await CommitModel.create({
        organization: acme.id, repository: repo!._id, sha: sha(), message: `${c.message} (${task.key})`,
        authorLogin: c.author, authorName: c.name, committedAt: hoursAgo(c.hours), branch: prs[0]?.branch.replace(/[A-Z]+-\d+/, task.key) ?? 'main',
      });
      await TaskLinkModel.create({ organization: acme.id, project: task.project, task: task._id, kind: 'commit', target: doc._id });
    }
  }
  await linkActivity('Build the pricing section', webRepo, [
    { title: 'Pricing cards and plan toggle', state: 'open', review: 'changes_requested', author: 'arjun-singh', branch: 'feature/WEB-6-pricing', hours: 3 },
  ], [
    { message: 'Add pricing card component', author: 'arjun-singh', name: 'Arjun Singh', hours: 30 },
    { message: 'Monthly / yearly toggle', author: 'arjun-singh', name: 'Arjun Singh', hours: 8 },
    { message: 'Address review: spacing on mobile', author: 'arjun-singh', name: 'Arjun Singh', hours: 2 },
  ]);
  await linkActivity('Set up preview deploys', webRepo, [
    { title: 'Preview deploy for every pull request', state: 'closed', merged: true, review: 'approved', author: 'ritesh-kumar', branch: 'ci/WEB-20-previews', hours: 96 },
  ], [
    { message: 'Deploy previews from CI', author: 'ritesh-kumar', name: 'Ritesh Kumar', hours: 120 },
  ]);
  await linkActivity('Blog list page', webRepo, [
    { title: 'Blog list with pagination', state: 'open', review: 'approved', author: 'neha-patel', branch: 'feature/WEB-8-blog', hours: 5 },
  ], [
    { message: 'Blog list layout', author: 'neha-patel', name: 'Neha Patel', hours: 26 },
    { message: 'Fix spacing between posts', author: 'neha-patel', name: 'Neha Patel', hours: 6 },
  ]);
  await linkActivity('Cookie consent banner', webRepo, [
    { title: 'Cookie consent banner', state: 'open', draft: true, author: 'arjun-singh', branch: 'feature/WEB-16-cookies', hours: 1 },
  ], []);
  await linkActivity('Pagination on list endpoints', apiRepo, [
    { title: 'Cursor pagination for list endpoints', state: 'open', review: 'approved', author: 'ritesh-kumar', branch: 'feature/API-7-pagination', hours: 4 },
  ], [
    { message: 'Cursor-based pagination helper', author: 'ritesh-kumar', name: 'Ritesh Kumar', hours: 28 },
    { message: 'Cap limit at 100 and document it', author: 'ritesh-kumar', name: 'Ritesh Kumar', hours: 5 },
  ]);
  await linkActivity('Auth with API keys', apiRepo, [
    { title: 'API key authentication', state: 'closed', merged: true, review: 'approved', author: 'ritesh-kumar', branch: 'feature/API-9-keys', hours: 50 },
    { title: 'Try JWT for API auth (superseded)', state: 'closed', author: 'kabir-rao', branch: 'spike/API-9-jwt', hours: 70 },
  ], [
    { message: 'Hash API keys at rest', author: 'ritesh-kumar', name: 'Ritesh Kumar', hours: 55 },
  ]);

  // --- What to expect ------------------------------------------------------------------------------
  const summary = (await call(ritesh.agent, 'get', `/organizations/${acme.id}/tasks/summary`)).summary;
  console.log('\nAccounts (password for all: %s)', SEED_PASSWORD);
  console.table([
    { email: ritesh.email, 'Acme Labs': 'Owner', Globex: 'Developer' },
    { email: shreya.email, 'Acme Labs': 'Admin', Globex: '-' },
    { email: priya.email, 'Acme Labs': 'Project Manager (Website lead)', Globex: '-' },
    { email: arjun.email, 'Acme Labs': 'Developer (Website, Mobile App, API Platform)', Globex: '-' },
    { email: neha.email, 'Acme Labs': 'Developer (Website, Mobile App, Design System)', Globex: '-' },
    { email: kabir.email, 'Acme Labs': 'Developer (Website, API Platform, Design System)', Globex: '-' },
    { email: ananya.email, 'Acme Labs': 'Developer / QA (Website, Mobile App, API Platform)', Globex: '-' },
    { email: omar.email, 'Acme Labs': '-', Globex: 'Owner' },
  ]);
  console.log('Acme Labs projects: Website (WEB, 24 tasks), Mobile App (MOB, 13), API Platform (API, 15), Design System (DS, 6), Old Website (OLD, archived)');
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
