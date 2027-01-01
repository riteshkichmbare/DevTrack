import type { Request, Response } from 'express';
import { CommentModel, type CommentDocument } from '../models/comment.model.js';
import { TaskModel } from '../models/task.model.js';
import { ApiError } from '../utils/ApiError.js';
import { notify, taskKey, taskLink } from '../utils/notify.js';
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
  const { body } = res.locals.validated.body as { body: string };
  const task = req.task!;

  const comment = await CommentModel.create({
    organization: task.organization,
    project: task.project,
    task: task._id,
    author: req.user!._id,
    body,
  });
  await TaskModel.updateOne({ _id: task._id }, { $inc: { commentCount: 1 } });

  // The assignee and the creator hear about it (never the commenter; one notification each).
  const project = req.project!;
  await notify({
    type: 'task_commented',
    recipients: [task.assignee, task.createdBy].map((v) => (v && typeof v === 'object' && '_id' in v ? v._id : v) as never),
    actor: req.user!,
    organization: task.organization,
    task: task._id,
    project: project._id,
    data: {
      taskKey: taskKey(project, task),
      taskTitle: task.title,
      projectName: project.name,
      organizationName: req.organization?.name ?? null,
      excerpt: body.length > 200 ? `${body.slice(0, 197)}...` : body,
    },
    link: taskLink(task.organization, project._id, task._id),
  });

  await comment.populate({ path: 'author', select: PUBLIC_USER_FIELDS });
  sendSuccess(res, { comment: commentToResponse(comment, req) }, 201);
  broadcastComment(req, 'comment:created', comment);
}

/** PATCH /tasks/:taskId/comments/:commentId (its author only). */
export async function updateComment(req: Request, res: Response) {
  const { body } = res.locals.validated.body as { body: string };
  const comment = await findComment(req, res);
  if (!isAuthor(comment, req)) throw ApiError.forbidden('Only the author can edit a comment');

  if (comment.body !== body) {
    comment.body = body;
    comment.editedAt = new Date();
    await comment.save();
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
