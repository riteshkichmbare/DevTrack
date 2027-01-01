import type { ClientSession, Types } from 'mongoose';
import { ActivityModel } from '../models/activity.model.js';
import { CommentModel } from '../models/comment.model.js';
import { TaskModel } from '../models/task.model.js';

type Id = Types.ObjectId | string;

/** Deletes everything inside a project: its tasks, their comments and history. */
export async function deleteProjectContent(projectId: Id, session?: ClientSession): Promise<void> {
  await CommentModel.deleteMany({ project: projectId }, { session });
  await ActivityModel.deleteMany({ project: projectId }, { session });
  await TaskModel.deleteMany({ project: projectId }, { session });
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
