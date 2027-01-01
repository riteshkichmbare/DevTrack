import type { Request, Response } from 'express';
import { CommentModel, type CommentDocument } from '../models/comment.model.js';
import { MembershipModel } from '../models/membership.model.js';
import { TaskModel, type TaskDocument } from '../models/task.model.js';
import { UserModel } from '../models/user.model.js';
import { ApiError } from '../utils/ApiError.js';
import { mentionedIds, mentionsToText, normalizeMentions } from '../utils/mentions.js';
import { notify, taskKey, taskLink, type EmailPreference } from '../utils/notify.js';
import { emitToProject, socketIdFrom } from '../realtime/io.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { canManageProject } from '../utils/projectPermissions.js';
import { PUBLIC_USER_FIELDS, toPersonOrNull } from '../utils/publicUser.js';
import type { ListCommentsQuery } from '../validators/task.validators.js';

function authorId(comment: CommentDocument): string {
  const author = comment.author as unknown;
  return author && typeof author === 'object' && '_id' in author ? String(author._id) : String(author);
}

function isAuthor(comment: CommentDocument, req: Request) {
  return authorId(comment) === String(req.user!._id);
}

function canDelete(comment: CommentDocument, req: Request) {
  return isAuthor(comment, req) || canManageProject(req.membership!.role, req.user!._id, req.project!);
}

export function commentToResponse(comment: CommentDocument, req: Request) {
  return {
    id: String(comment._id),
    taskId: String(comment.task),
    body: comment.body,
    author: toPersonOrNull(comment.author) ?? { userId: authorId(comment), name: 'Former member', email: '', avatarUrl: null },
    editedAt: comment.editedAt ?? null,
    createdAt: comment.createdAt,
    updatedAt: comment.updatedAt,
    canEdit: isAuthor(comment, req),
    canDelete: canDelete(comment, req),
  };
}

/** Tells everyone else viewing the project which comment changed (they reload that task). */
function broadcastComment(req: Request, event: 'comment:created' | 'comment:updated' | 'comment:deleted', comment: CommentDocument) {
  const projectId = String(comment.project);
  emitToProject(projectId, event, { projectId, taskId: String(comment.task), commentId: String(comment._id) }, socketIdFrom(req));
}

/** The comment :commentId, only on this task (loadTask already limited it to this organization). */
async function findComment(req: Request, res: Response): Promise<CommentDocument> {
  const { commentId } = res.locals.validated.params as { commentId: string };
  const comment = await CommentModel.findOne({ _id: commentId, task: req.task!._id, organization: req.organization!._id });
  if (!comment) throw ApiError.notFound('Comment not found');
  return comment;
}

const COMMENT_MAX = 5000;

/**
 * The body with mentions checked against the project's members (see utils/mentions.ts), and who is
 * mentioned. Too long once real names are filled in: 400.
 */
async function withMentions(req: Request, body: string) {
  const memberIds = req.project!.members.map((m) => m.user);
  const users = mentionedIds(body).length ? await UserModel.find({ _id: { $in: memberIds } }).select('name') : [];
  const result = normalizeMentions(body, new Map(users.map((u) => [String(u._id), u.name])));
  if (result.body.length > COMMENT_MAX) throw ApiError.badRequest('The comment is too long');
  return result;
}

const excerptOf = (body: string) => {
  const text = mentionsToText(body);
  return text.length > 200 ? `${text.slice(0, 197)}...` : text;
};

/** Notifies `userIds` that they were mentioned in a comment on the request's task. */
async function notifyMentioned(
  req: Request,
  task: TaskDocument,
  userIds: string[],
  body: string,
  emailPreference?: EmailPreference | null,
) {
  const project = req.project!;
  await notify({
    type: 'mentioned',
    recipients: userIds,
    emailPreference,
    actor: req.user!,
    organization: task.organization,
    task: task._id,
    project: project._id,
    data: {
      taskKey: taskKey(project, task),
      taskTitle: task.title,
      projectName: project.name,
      organizationName: req.organization?.name ?? null,
      excerpt: excerptOf(body),
    },
    link: taskLink(task.organization, project._id, task._id),
  });
}

/** GET /tasks/:taskId/comments?limit=50&cursor=... (any member), oldest first, in pages. */
export async function listComments(req: Request, res: Response) {
  const { limit, cursor } = res.locals.validated.query as ListCommentsQuery;

  const filter: Record<string, unknown> = { task: req.task!._id, organization: req.organization!._id };
  if (cursor) filter._id = { $gt: cursor };

  // One extra tells whether there is another page.
  const page = await CommentModel.find(filter)
    .sort({ _id: 1 })
    .limit(limit + 1)
    .populate({ path: 'author', select: PUBLIC_USER_FIELDS });
  const comments = page.slice(0, limit);

  sendSuccess(res, {
    comments: comments.map((c) => commentToResponse(c, req)),
    nextCursor: page.length > limit ? String(comments[comments.length - 1]!._id) : null,
  });
}

/** POST /tasks/:taskId/comments (project members and managers). */
export async function createComment(req: Request, res: Response) {
  const task = req.task!;
  const { body, userIds } = await withMentions(req, (res.locals.validated.body as { body: string }).body);

  const comment = await CommentModel.create({
    organization: task.organization,
    project: task.project,
    task: task._id,
    author: req.user!._id,
    body,
  });
  await TaskModel.updateOne({ _id: task._id }, { $inc: { commentCount: 1 } });

  // Mentioned people hear about it as a mention; the assignee and the creator as a comment (never
  // the commenter; one notification each).
  // A mentioned assignee or creator would have had the comment email: they still get it, as the mention.
  // The creator stays on a task after leaving the organization: only current members are told.
  const candidates = [task.assignee, task.createdBy]
    .map((v) => (v && typeof v === 'object' && '_id' in v ? v._id : v))
    .filter(Boolean)
    .map(String);
  const members = await MembershipModel.find({ organization: task.organization, user: { $in: candidates } }).distinct('user');
  const watchers = new Set(members.map(String));
  await notifyMentioned(req, task, userIds.filter((id) => watchers.has(id)), body, 'comments');
  await notifyMentioned(req, task, userIds.filter((id) => !watchers.has(id)), body);
  const project = req.project!;
  const mentioned = new Set(userIds);
  await notify({
    type: 'task_commented',
    recipients: [...watchers].filter((id) => !mentioned.has(id)),
    actor: req.user!,
    organization: task.organization,
    task: task._id,
    project: project._id,
    data: {
      taskKey: taskKey(project, task),
      taskTitle: task.title,
      projectName: project.name,
      organizationName: req.organization?.name ?? null,
      excerpt: excerptOf(body),
    },
    link: taskLink(task.organization, project._id, task._id),
  });

  await comment.populate({ path: 'author', select: PUBLIC_USER_FIELDS });
  sendSuccess(res, { comment: commentToResponse(comment, req) }, 201);
  broadcastComment(req, 'comment:created', comment);
}

/** PATCH /tasks/:taskId/comments/:commentId (its author only). */
export async function updateComment(req: Request, res: Response) {
  const comment = await findComment(req, res);
  if (!isAuthor(comment, req)) throw ApiError.forbidden('Only the author can edit a comment');
  const { body, userIds } = await withMentions(req, (res.locals.validated.body as { body: string }).body);

  if (comment.body !== body) {
    const before = new Set(mentionedIds(comment.body));
    comment.body = body;
    comment.editedAt = new Date();
    await comment.save();
    // Only people this edit newly mentions: nobody is told twice about the same comment.
    await notifyMentioned(req, req.task!, userIds.filter((id) => !before.has(id)), body);
    broadcastComment(req, 'comment:updated', comment);
  }
  await comment.populate({ path: 'author', select: PUBLIC_USER_FIELDS });
  sendSuccess(res, { comment: commentToResponse(comment, req) });
}

/** DELETE /tasks/:taskId/comments/:commentId (its author, owners, admins, the project lead). */
export async function deleteComment(req: Request, res: Response) {
  const comment = await findComment(req, res);
  if (!canDelete(comment, req)) {
    throw ApiError.forbidden('Only the author, owners, admins and the project lead can delete a comment');
  }

  const { deletedCount } = await CommentModel.deleteOne({ _id: comment._id });
  // Only count what was really deleted (two deletes at the same moment must not go below zero).
  if (deletedCount) {
    await TaskModel.updateOne({ _id: comment.task, commentCount: { $gt: 0 } }, { $inc: { commentCount: -1 } });
    broadcastComment(req, 'comment:deleted', comment);
  }
  sendSuccess(res, null);
}
