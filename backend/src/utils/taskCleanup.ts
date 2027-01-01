import type { ClientSession, Types } from 'mongoose';
import { ActivityModel } from '../models/activity.model.js';
import { CommentModel } from '../models/comment.model.js';
import { TaskModel } from '../models/task.model.js';
import { TaskLinkModel } from '../models/taskLink.model.js';

type Id = Types.ObjectId | string;

/**
 * Deletes tasks and everything attached to them: comments, history and GitHub links (a leftover
 * link would let a later PR event write history for a task that no longer exists).
 */
async function deleteTasksWhere(filter: { project: Id } | { task: Id }, session?: ClientSession): Promise<void> {
  await CommentModel.deleteMany(filter, { session });
  await ActivityModel.deleteMany(filter, { session });
  await TaskLinkModel.deleteMany(filter, { session });
  await TaskModel.deleteMany('task' in filter ? { _id: filter.task } : filter, { session });
}

/** Deletes everything inside a project: its tasks, their comments, history and GitHub links. */
export function deleteProjectContent(projectId: Id, session?: ClientSession): Promise<void> {
  return deleteTasksWhere({ project: projectId }, session);
}

/** Deletes one task with its comments, history and GitHub links. */
export function deleteTaskContent(taskId: Id, session?: ClientSession): Promise<void> {
  return deleteTasksWhere({ task: taskId }, session);
}

/** Someone left a project: their tasks in it become unassigned (the tasks themselves stay). */
export async function unassignUserFromProjectTasks(projectId: Id, userId: Id, session?: ClientSession): Promise<void> {
  await TaskModel.updateMany({ project: projectId, assignee: userId }, { $set: { assignee: null } }, { session });
}

/** Someone left an organization: unassign them from every task in it. */
export async function unassignUserFromOrganizationTasks(
  organizationId: Id,
  userId: Id,
  session?: ClientSession,
): Promise<void> {
  await TaskModel.updateMany(
    { organization: organizationId, assignee: userId },
    { $set: { assignee: null } },
    { session },
  );
}
