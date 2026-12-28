import type { RequestHandler } from 'express';
import { ProjectModel } from '../models/project.model.js';
import { TaskModel, type TaskDocument } from '../models/task.model.js';
import { ApiError } from '../utils/ApiError.js';
import { canEditTasks } from '../utils/projectPermissions.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by loadTask on routes under /organizations/:orgId/tasks/:taskId. */
      task?: TaskDocument;
    }
  }
}

const OBJECT_ID = /^[a-f0-9]{24}$/i;

/**
 * Loads :taskId, but ONLY from the organization in the URL (checked by requireOrgMember), and its
 * project as req.project (for permissions and the archived check). A task id from another
 * organization is simply "not found". Must run after requireOrgMember.
 */
export const loadTask: RequestHandler = async (req, _res, next) => {
  const { taskId } = req.params;
  if (typeof taskId !== 'string' || !OBJECT_ID.test(taskId)) return next(ApiError.notFound('Task not found'));

  const organizationId = req.organization!._id;
  const task = await TaskModel.findOne({ _id: taskId, organization: organizationId });
  if (!task) return next(ApiError.notFound('Task not found'));

  const project = await ProjectModel.findOne({ _id: task.project, organization: organizationId });
  if (!project) return next(ApiError.notFound('Task not found'));

  req.task = task;
  req.project = project;
  next();
};

/** Project members and project managers (owner, admin, the lead). Needs req.project. */
export const requireTaskEditor: RequestHandler = (req, _res, next) => {
  if (!canEditTasks(req.membership!.role, req.user!._id, req.project!)) {
    return next(ApiError.forbidden('Only members of this project can change its tasks'));
  }
  next();
};
