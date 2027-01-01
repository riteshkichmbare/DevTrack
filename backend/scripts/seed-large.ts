/**
 * Stress data: adds a "Big Corp" organization with many projects, people and tasks, to check that
 * pages stay fast and readable with a lot of data. Run AFTER `npm run seed` (it adds Ritesh as
 * owner of Big Corp). Both use the same local database, devtrack_seed, unless SEED_MONGODB_URI says
 * otherwise:
 *
 *   npm run seed
 *   npm run seed:large
 *
 * Then open it: MONGODB_URI=mongodb://127.0.0.1:27017/devtrack_seed npm run dev
 *
 * Optional: PROJECTS=80 MEMBERS=150 TASKS=30000. Like the normal seed, it NEVER uses MONGODB_URI
 * from .env (that may be the real Atlas database) and refuses any database not on this machine.
 */
import mongoose from 'mongoose';
import { MembershipModel } from '../src/models/membership.model.js';
import { OrganizationModel } from '../src/models/organization.model.js';
import { ProjectModel } from '../src/models/project.model.js';
import { TASK_POINTS, TASK_PRIORITIES, TASK_STATUSES, TaskModel } from '../src/models/task.model.js';
import { UserModel } from '../src/models/user.model.js';

const uri = process.env.SEED_MONGODB_URI ?? 'mongodb://127.0.0.1:27017/devtrack_seed'; // same default as npm run seed
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(uri)) {
  console.error(`Refusing ${uri.replace(/\/\/[^@]*@/, '//<hidden>@')}: seed:large only writes to a database on this machine.`);
  process.exit(1);
}

const PROJECTS = Number(process.env.PROJECTS ?? 80);
const MEMBERS = Number(process.env.MEMBERS ?? 150);
const TASKS = Number(process.env.TASKS ?? 30_000);
const DAY = 86_400_000;

const WORDS = ['Platform', 'Payments', 'Checkout', 'Analytics', 'Mobile', 'Search', 'Onboarding', 'Billing', 'Identity', 'Reporting', 'Notifications', 'Integrations', 'Marketplace', 'Internal Tools', 'Growth', 'Infrastructure'];
const VERBS = ['Fix', 'Build', 'Refactor', 'Design', 'Test', 'Document', 'Migrate', 'Investigate', 'Speed up', 'Clean up'];
const THINGS = ['the login flow', 'invoice export', 'the settings page', 'webhook retries', 'the data table', 'push notifications', 'the onboarding checklist', 'rate limiting', 'the audit log', 'CSV import'];
const FIRST = ['Aarav', 'Diya', 'Kabir', 'Meera', 'Rohan', 'Saanvi', 'Vihaan', 'Anika', 'Ishaan', 'Kiara', 'Arjun', 'Tara', 'Dev', 'Nisha', 'Yash'];
const LAST = ['Sharma', 'Patel', 'Reddy', 'Iyer', 'Nair', 'Gupta', 'Mehta', 'Rao', 'Joshi', 'Kapoor'];
const pick = <T>(list: readonly T[], i: number) => list[i % list.length]!;

async function main() {
  await mongoose.connect(uri!);
  const owner = await UserModel.findOne({ email: 'ritesh@devtrack.test' });
  if (!owner) throw new Error(`Run \`npm run seed\` first (same database, ${uri}): Ritesh owns Big Corp.`);

  const old = await OrganizationModel.findOne({ slug: 'big-corp' });
  if (old) {
    await Promise.all([
      TaskModel.deleteMany({ organization: old._id }),
      ProjectModel.deleteMany({ organization: old._id }),
      MembershipModel.deleteMany({ organization: old._id }),
    ]);
    await UserModel.deleteMany({ email: /@bigcorp\.test$/ });
    await old.deleteOne();
  }

  const org = await OrganizationModel.create({ name: 'Big Corp', slug: 'big-corp', createdBy: owner._id });
  const people = await UserModel.insertMany(
    Array.from({ length: MEMBERS }, (_, i) => ({
      name: `${pick(FIRST, i)} ${pick(LAST, Math.floor(i / FIRST.length))}${i >= 150 ? ` ${i}` : ''}`,
      email: `person${i}@bigcorp.test`,
    })),
  );
  await MembershipModel.insertMany([
    { organization: org._id, user: owner._id, role: 'owner' },
    ...people.map((p, i) => ({ organization: org._id, user: p._id, role: i % 10 === 0 ? 'project_manager' : 'developer' })),
  ]);

  const projects = await ProjectModel.insertMany(
    Array.from({ length: PROJECTS }, (_, i) => {
      const team = Array.from({ length: 12 }, (_, j) => people[(i * 7 + j) % people.length]!);
      return {
        organization: org._id,
        name: `${pick(WORDS, i)} ${i < WORDS.length ? '' : `${Math.floor(i / WORDS.length) + 1} `}— a very long project name to test truncation`.slice(0, 80),
        key: `P${String(i).padStart(2, '0')}`.slice(0, 6),
        lead: team[0]!._id,
        members: [{ user: owner._id }, ...team.map((u) => ({ user: u._id }))],
        createdBy: owner._id,
        status: i % 15 === 14 ? 'archived' : 'active',
      };
    }),
  );

  const now = Date.now();
  const counters = new Map<string, number>();
  const batch: Record<string, unknown>[] = [];
  for (let i = 0; i < TASKS; i++) {
    const project = projects[(i * 13) % projects.length]!;
    const number = (counters.get(String(project._id)) ?? 0) + 1;
    counters.set(String(project._id), number);
    const status = pick(TASK_STATUSES, (i * 7) % 11 === 0 ? 4 : i % TASK_STATUSES.length);
    // Spread over 8 weeks so the Velocity card has history.
    const completedAt = status === 'completed' ? new Date(now - ((i * 37) % 56) * DAY) : null;
    batch.push({
      organization: org._id,
      project: project._id,
      number,
      title: `${pick(VERBS, i)} ${pick(THINGS, i * 3)} (#${number})`,
      status,
      priority: pick(TASK_PRIORITIES, i * 5),
      points: i % 6 === 0 ? null : pick(TASK_POINTS, i * 7),
      assignee: i % 9 === 0 ? null : (i % 4 === 0 ? owner._id : people[(i * 31) % people.length]!._id),
      labels: i % 3 === 0 ? ['backend'] : i % 3 === 1 ? ['frontend', 'bug'] : [],
      dueDate: i % 4 === 0 ? new Date(now + (((i * 17) % 40) - 15) * DAY) : null,
      position: number * 1024,
      completedAt,
      statusChangedAt: completedAt ?? new Date(now - ((i * 11) % 30) * DAY),
      createdBy: owner._id,
    });
    if (batch.length === 5000) await TaskModel.insertMany(batch.splice(0), { ordered: false });
  }
  if (batch.length) await TaskModel.insertMany(batch, { ordered: false });
  await Promise.all(
    projects.map((p) => ProjectModel.updateOne({ _id: p._id }, { taskCounter: counters.get(String(p._id)) ?? 0 })),
  );

  console.log(`Big Corp: ${PROJECTS} projects, ${MEMBERS + 1} members, ${TASKS} tasks. Log in as ritesh@devtrack.test.`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect();
  process.exit(1);
});

