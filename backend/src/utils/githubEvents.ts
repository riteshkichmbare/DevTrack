import type { Types } from 'mongoose';
import { z } from 'zod';
import { CommitModel } from '../models/commit.model.js';
import { GithubInstallationModel } from '../models/githubInstallation.model.js';
import { PullRequestModel, type PullRequestDocument, type ReviewDecision } from '../models/pullRequest.model.js';
import { RepositoryModel, type RepositoryDocument } from '../models/repository.model.js';
import { ProjectModel } from '../models/project.model.js';
import { TaskModel } from '../models/task.model.js';
import { TaskLinkModel } from '../models/taskLink.model.js';
import { notify, taskKey, taskLink } from './notify.js';
import { linkMentionedTasks } from './taskKeys.js';
import { recordActivity } from './activity.js';

/**
 * What DevTrack does with each GitHub webhook event. Called by the webhook controller after the
 * signature is verified and the delivery is known to be new.
 *
 * Only the payload fields DevTrack uses are parsed (zod drops the rest). A payload missing them
 * throws a ZodError, the delivery is marked failed and GitHub's "Redeliver" can retry it.
 */

export type EventResult = {
  status: 'processed' | 'ignored';
  reason?: string;
  details?: Record<string, unknown>;
};

const NOT_CONNECTED = 'The GitHub installation is not connected to a DevTrack organization';
const MAX_MESSAGE = 5000;
const MAX_PR_BODY = 10000;

// --- Payload pieces -------------------------------------------------------------------------

const accountSchema = z.object({ id: z.number(), login: z.string(), type: z.string().optional() });

const repositorySchema = z.object({
  id: z.number(),
  name: z.string(),
  full_name: z.string(),
  private: z.boolean().optional(),
  html_url: z.string().optional(),
  default_branch: z.string().optional(),
});
export type RepositoryPayload = z.infer<typeof repositorySchema>;

const installationSchema = z.object({
  id: z.number(),
  account: accountSchema.optional(),
  repository_selection: z.string().optional(),
});

const pullRequestSchema = z.object({
  id: z.number(),
  number: z.number(),
  title: z.string(),
  body: z.string().nullish(),
  html_url: z.string(),
  state: z.enum(['open', 'closed']),
  draft: z.boolean().optional(),
  merged: z.boolean().nullish(),
  merged_at: z.string().nullish(),
  closed_at: z.string().nullish(),
  created_at: z.string(),
  updated_at: z.string(),
  user: z.object({ login: z.string() }).nullish(),
  head: z.object({ ref: z.string() }),
  base: z.object({ ref: z.string() }),
});
type PullRequestPayload = z.infer<typeof pullRequestSchema>;

// --- Installations and repositories ----------------------------------------------------------

async function saveInstallation(installation: z.infer<typeof installationSchema>, status: 'active' | 'suspended' | 'deleted') {
  return GithubInstallationModel.findOneAndUpdate(
    { installationId: installation.id },
    {
      $set: {
        status,
        ...(installation.account && {
          account: { id: installation.account.id, login: installation.account.login, type: installation.account.type ?? null },
        }),
        ...(installation.repository_selection && { repositorySelection: installation.repository_selection }),
      },
    },
    { upsert: true, returnDocument: 'after' },
  );
}

export async function saveRepositories(installationId: number, organization: Types.ObjectId | null, repos: RepositoryPayload[]) {
  if (repos.length === 0) return;
  await RepositoryModel.bulkWrite(
    repos.map((repo) => ({
      updateOne: {
        filter: { githubId: repo.id },
        update: {
          $set: {
            installationId,
            organization,
            name: repo.name,
            fullName: repo.full_name,
            private: repo.private ?? false,
            htmlUrl: repo.html_url ?? `https://github.com/${repo.full_name}`,
            ...(repo.default_branch && { defaultBranch: repo.default_branch }),
            removedAt: null,
          },
        },
        upsert: true,
      },
    })),
    { ordered: false },
  );
}

export async function markRepositoriesRemoved(filter: Record<string, unknown>) {
  await RepositoryModel.updateMany({ ...filter, removedAt: null }, { $set: { removedAt: new Date() } });
}

const installationEventSchema = z.object({
  action: z.string(),
  installation: installationSchema,
  repositories: z.array(repositorySchema).optional(),
});

async function onInstallation(payload: unknown): Promise<EventResult> {
  const { action, installation, repositories } = installationEventSchema.parse(payload);

  if (action === 'deleted') {
    await saveInstallation(installation, 'deleted');
    await markRepositoriesRemoved({ installationId: installation.id });
    return { status: 'processed' };
  }
  if (action === 'suspend') {
    await saveInstallation(installation, 'suspended');
    return { status: 'processed' };
  }
  // created, unsuspend, new_permissions_accepted
  const saved = await saveInstallation(installation, 'active');
  await saveRepositories(installation.id, saved.organization ?? null, repositories ?? []);
  return { status: 'processed', details: { repositories: repositories?.length ?? 0 } };
}

const installationRepositoriesEventSchema = z.object({
  installation: installationSchema,
  repositories_added: z.array(repositorySchema).default([]),
  repositories_removed: z.array(z.object({ id: z.number() })).default([]),
});

async function onInstallationRepositories(payload: unknown): Promise<EventResult> {
  const { installation, repositories_added, repositories_removed } = installationRepositoriesEventSchema.parse(payload);
  const saved = await saveInstallation(installation, 'active');
  await saveRepositories(installation.id, saved.organization ?? null, repositories_added);
  if (repositories_removed.length > 0) {
    await markRepositoriesRemoved({ githubId: { $in: repositories_removed.map((r) => r.id) } });
  }
  return { status: 'processed', details: { added: repositories_added.length, removed: repositories_removed.length } };
}

// --- Repository activity ------------------------------------------------------------------------

type Context = { organization: Types.ObjectId; repository: RepositoryDocument };

const activityEnvelopeSchema = z.object({
  installation: z.object({ id: z.number() }).optional(),
  repository: repositorySchema,
});

/**
 * The DevTrack organization and stored repository an activity event belongs to, or null if the
 * installation is unknown, deleted, or not connected to an organization.
 */
async function resolveContext(payload: unknown): Promise<Context | null> {
  const { installation, repository } = activityEnvelopeSchema.parse(payload);
  if (!installation) return null;

  const saved = await GithubInstallationModel.findOne({ installationId: installation.id });
  if (!saved?.organization || saved.status === 'deleted') return null;

  await saveRepositories(installation.id, saved.organization, [repository]);
  const repo = await RepositoryModel.findOne({ githubId: repository.id });
  return repo ? { organization: saved.organization, repository: repo } : null;
}

const pushEventSchema = z.object({
  ref: z.string(),
  deleted: z.boolean().optional(),
  commits: z
    .array(
      z.object({
        id: z.string(),
        message: z.string(),
        timestamp: z.string().nullish(),
        url: z.string().nullish(),
        author: z.object({ name: z.string().nullish(), username: z.string().nullish() }).nullish(),
      }),
    )
    .default([]),
});

async function onPush(payload: unknown): Promise<EventResult> {
  const push = pushEventSchema.parse(payload);
  if (push.deleted || push.commits.length === 0) return { status: 'ignored', reason: 'No commits in this push' };

  const context = await resolveContext(payload);
  if (!context) return { status: 'ignored', reason: NOT_CONNECTED };
  const { organization, repository } = context;
  const branch = push.ref.startsWith('refs/heads/') ? push.ref.slice('refs/heads/'.length) : null;

  // $setOnInsert: a commit already stored (pushed to another branch before) keeps its first branch.
  await CommitModel.bulkWrite(
    push.commits.map((c) => ({
      updateOne: {
        filter: { repository: repository._id, sha: c.id },
        update: {
          $setOnInsert: {
            organization,
            repository: repository._id,
            sha: c.id,
            message: c.message.slice(0, MAX_MESSAGE),
            url: c.url ?? null,
            authorName: c.author?.name ?? null,
            authorLogin: c.author?.username ?? null,
            committedAt: c.timestamp ? new Date(c.timestamp) : null,
            branch,
          },
        },
        upsert: true,
      },
    })),
    { ordered: false },
  );

  const stored = await CommitModel.find({ repository: repository._id, sha: { $in: push.commits.map((c) => c.id) } }).select('_id message sha');
  const linked = new Set<string>();
  for (const commit of stored) {
    const label = `commit ${commit.sha.slice(0, 7)}`;
    for (const key of await linkMentionedTasks(organization, 'commit', commit._id, [commit.message], label)) linked.add(key);
  }
  return { status: 'processed', details: { commits: stored.length, linkedTasks: [...linked] } };
}

/**
 * Saves the pull request, unless the stored copy is newer (GitHub does not guarantee the order of
 * deliveries: a late "opened" must not undo a "closed").
 */
async function savePullRequest(context: Context, pr: PullRequestPayload): Promise<PullRequestDocument> {
  const githubUpdatedAt = new Date(pr.updated_at);
  const fields = {
    organization: context.organization,
    repository: context.repository._id,
    githubId: pr.id,
    number: pr.number,
    title: pr.title,
    body: (pr.body ?? '').slice(0, MAX_PR_BODY),
    url: pr.html_url,
    state: pr.state,
    draft: pr.draft ?? false,
    merged: pr.merged ?? Boolean(pr.merged_at),
    mergedAt: pr.merged_at ? new Date(pr.merged_at) : null,
    closedAt: pr.closed_at ? new Date(pr.closed_at) : null,
    openedAt: new Date(pr.created_at),
    authorLogin: pr.user?.login ?? null,
    headRef: pr.head.ref,
    baseRef: pr.base.ref,
    githubUpdatedAt,
  };
  const key = { repository: context.repository._id, number: pr.number };

  const updated = await PullRequestModel.findOneAndUpdate(
    { ...key, $or: [{ githubUpdatedAt: null }, { githubUpdatedAt: { $lte: githubUpdatedAt } }] },
    { $set: fields },
    { returnDocument: 'after' },
  );
  if (updated) return updated;

  const existing = await PullRequestModel.findOne(key);
  if (existing) return existing; // stored copy is newer: keep it

  try {
    return await PullRequestModel.create(fields);
  } catch (err) {
    // Another delivery for the same pull request created it a moment ago.
    if ((err as { code?: number }).code === 11000) return (await PullRequestModel.findOne(key))!;
    throw err;
  }
}

const pullRequestEventSchema = z.object({ action: z.string(), pull_request: pullRequestSchema });

/** Tells the assignees of the tasks a pull request is linked to. */
async function notifyLinkedTasks(pr: PullRequestDocument, type: 'pr_merged' | 'pr_changes_requested') {
  const links = await TaskLinkModel.find({ organization: pr.organization, kind: 'pull_request', target: pr._id }).select('task');
  if (links.length === 0) return;
  const tasks = await TaskModel.find({ _id: { $in: links.map((l) => l.task) }, organization: pr.organization, assignee: { $ne: null } });
  const projects = await ProjectModel.find({ _id: { $in: tasks.map((t) => t.project) } }).select('key name');
  const projectById = new Map(projects.map((p) => [String(p._id), p]));

  for (const task of tasks) {
    const project = projectById.get(String(task.project));
    if (!project) continue;
    await notify({
      type,
      recipients: [task.assignee],
      organization: pr.organization,
      task: task._id,
      project: project._id,
      data: { taskKey: taskKey(project, task), taskTitle: task.title, projectName: project.name, prNumber: pr.number, prTitle: pr.title },
      link: taskLink(pr.organization, project._id, task._id),
    });
  }
}

/** "PR #12 Fix navbar was merged" in the history of every task it is linked to. */
async function recordMerged(pr: PullRequestDocument) {
  const links = await TaskLinkModel.find({ organization: pr.organization, kind: 'pull_request', target: pr._id }).select('task project');
  await recordActivity(
    links.map((l) => ({ organization: pr.organization!, project: l.project, task: l.task, actor: null, type: 'pr_merged' as const, to: `PR #${pr.number} ${pr.title}` })),
  );
}

async function onPullRequest(payload: unknown): Promise<EventResult> {
  const { action, pull_request: pr } = pullRequestEventSchema.parse(payload);
  const context = await resolveContext(payload);
  if (!context) return { status: 'ignored', reason: NOT_CONNECTED };

  const saved = await savePullRequest(context, pr);
  const linkedTasks = await linkMentionedTasks(context.organization, 'pull_request', saved._id, [
    saved.title,
    saved.body,
    saved.headRef,
  ], `PR #${saved.number} ${saved.title}`);
  // Each delivery is handled once (webhook receipts), so a merge notifies once.
  if (action === 'closed' && pr.merged) {
    await notifyLinkedTasks(saved, 'pr_merged');
    await recordMerged(saved);
  }
  return { status: 'processed', details: { pullRequest: saved.number, linkedTasks } };
}

const reviewEventSchema = z.object({
  action: z.string(), // submitted, edited, dismissed
  review: z.object({
    user: z.object({ login: z.string() }).nullish(),
    state: z.string(), // approved, changes_requested, commented, dismissed (any case)
    submitted_at: z.string().nullish(),
  }),
  pull_request: pullRequestSchema,
});

/** Changes requested by anyone wins over approvals; otherwise any approval approves. */
function reviewDecision(reviews: { state: string }[]): ReviewDecision {
  if (reviews.some((r) => r.state === 'changes_requested')) return 'changes_requested';
  if (reviews.some((r) => r.state === 'approved')) return 'approved';
  return 'none';
}

async function onPullRequestReview(payload: unknown): Promise<EventResult> {
  const { action, review, pull_request: pr } = reviewEventSchema.parse(payload);
  const context = await resolveContext(payload);
  if (!context) return { status: 'ignored', reason: NOT_CONNECTED };

  const saved = await savePullRequest(context, pr);
  const login = review.user?.login;
  const state = review.state.toLowerCase();
  if (login) {
    // Each reviewer counts once, with their latest decision. A comment-only review changes nothing.
    const current = saved.reviews.map((r) => ({ login: r.login, state: r.state, submittedAt: r.submittedAt }));
    const others = current.filter((r) => r.login !== login);
    let next = current;
    if (action === 'dismissed' || state === 'dismissed') next = others;
    else if (state === 'approved' || state === 'changes_requested') {
      next = [...others, { login, state, submittedAt: review.submitted_at ? new Date(review.submitted_at) : null }];
    }

    await PullRequestModel.updateOne({ _id: saved._id }, { $set: { reviews: next, reviewDecision: reviewDecision(next) } });
    if (action === 'submitted' && state === 'changes_requested') await notifyLinkedTasks(saved, 'pr_changes_requested');
  }
  return { status: 'processed', details: { pullRequest: saved.number } };
}

// --- Dispatch -------------------------------------------------------------------------------------

const handlers: Record<string, (payload: unknown) => Promise<EventResult>> = {
  installation: onInstallation,
  installation_repositories: onInstallationRepositories,
  push: onPush,
  pull_request: onPullRequest,
  pull_request_review: onPullRequestReview,
};

export async function handleGithubEvent(event: string, payload: unknown): Promise<EventResult> {
  if (event === 'ping') return { status: 'processed', details: { message: 'pong' } };
  const handler = handlers[event];
  if (!handler) return { status: 'ignored', reason: `DevTrack does not use "${event}" events yet` };
  return handler(payload);
}
