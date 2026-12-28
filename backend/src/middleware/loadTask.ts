import type { RequestHandler } from 'express';
import { TaskModel, type TaskDocument } from '../models/task.model.js';
import { ApiError } from '../utils/ApiError.js';
import { canEditTasks } from '../utils/projectPermissions.js';
import { taskNumberSchema } from '../validators/task.validators.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by loadTask on routes under .../projects/:projectId/tasks/:taskNumber. */
      task?: TaskDocument;
    }
  }
}

/**
 * Loads :taskNumber (the 42 in DT-42), but ONLY inside req.project, which loadProject already
 * limited to the organization in the URL. Must run after loadProject.
 */
export const loadTask: RequestHandler = async (req, _res, next) => {
  const parsed = taskNumberSchema.safeParse(req.params.taskNumber);
  if (!parsed.success) return next(ApiError.notFound('Task not found'));

  const task = await TaskModel.findOne({
    organization: req.organization!._id,
    project: req.project!._id,
    number: parsed.data,
  });
  if (!task) return next(ApiError.notFound('Task not found'));

  req.task = task;
  next();
};

/** Project members and project managers (owner, admin, the lead). Must run after loadProject. */
export const requireTaskEditor: RequestHandler = (req, _res, next) => {
  if (!canEditTasks(req.membership!.role, req.user!._id, req.project!)) {
    return next(ApiError.forbidden('Only members of this project can do this'));
  }
  next();
};
