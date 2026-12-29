import type { Request, Response } from 'express';
import { CommitModel } from '../models/commit.model.js';
import { PullRequestModel } from '../models/pullRequest.model.js';
import { RepositoryModel } from '../models/repository.model.js';
import { TaskLinkModel } from '../models/taskLink.model.js';
import { sendSuccess } from '../utils/apiResponse.js';

const LIMIT = 50;

/**
 * GET /organizations/:orgId/tasks/:taskId/github (after loadTask)
 * The pull requests and commits that mention this task, newest first.
 */
export async function getTaskGithubActivity(req: Request, res: Response) {
  const task = req.task!;
  const organization = req.organization!._id;

  const links = await TaskLinkModel.find({ organization, task: task._id }).select('kind target');
  const ids = (kind: string) => links.filter((l) => l.kind === kind).map((l) => l.target);

  const [pullRequests, commits] = await Promise.all([
    PullRequestModel.find({ organization, _id: { $in: ids('pull_request') } }).sort({ githubUpdatedAt: -1 }).limit(LIMIT),
    CommitModel.find({ organization, _id: { $in: ids('commit') } }).sort({ committedAt: -1 }).limit(LIMIT),
  ]);

  const repoIds = [...new Set([...pullRequests, ...commits].map((x) => String(x.repository)))];
  const repos = await RepositoryModel.find({ _id: { $in: repoIds } }).select('fullName');
  const repoName = new Map(repos.map((r) => [String(r._id), r.fullName]));

  sendSuccess(res, {
    pullRequests: pullRequests.map((pr) => ({
      id: String(pr._id),
      repository: repoName.get(String(pr.repository)) ?? null,
      number: pr.number,
      title: pr.title,
      url: pr.url,
      // One status for the UI: merged pull requests are also "closed" on GitHub.
      state: pr.merged ? 'merged' : pr.state,
      draft: pr.draft,
      reviewDecision: pr.reviewDecision,
      authorLogin: pr.authorLogin,
      headRef: pr.headRef,
      openedAt: pr.openedAt,
      updatedAt: pr.githubUpdatedAt,
    })),
    commits: commits.map((c) => ({
      id: String(c._id),
      repository: repoName.get(String(c.repository)) ?? null,
      sha: c.sha,
      shortSha: c.sha.slice(0, 7),
      message: c.message.split('\n')[0],
      url: c.url,
      authorName: c.authorName,
      authorLogin: c.authorLogin,
      branch: c.branch,
      committedAt: c.committedAt,
    })),
  });
}
