import { Router } from 'express';
import { createComment, deleteComment, listComments, updateComment } from '../controllers/comment.controller.js';
import { createLabel, deleteLabel, listLabels, updateLabel } from '../controllers/label.controller.js';
import {
  createTask,
  deleteTask,
  getTask,
  getTaskByKey,
  listTasks,
  moveTask,
  updateTask,
} from '../controllers/task.controller.js';
import { requireActiveProject, requireProjectManager } from '../middleware/loadProject.js';
import { loadTask, requireTaskEditor } from '../middleware/loadTask.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  commentBodySchema,
  commentParamsSchema,
  createLabelSchema,
  createTaskSchema,
  labelParamsSchema,
  listCommentsQuerySchema,
  listTasksQuerySchema,
  moveTaskSchema,
  updateLabelSchema,
  updateTaskSchema,
} from '../validators/task.validators.js';

/*
 * Mounted under /organizations/:orgId/projects/:projectId, after loadProject, so req.project is
 * always a project of this organization. Reading is open to every organization member; every
 * write also needs an active (not archived) project.
 */

// --- /tasks ---------------------------------------------------------------------------------

export const taskRouter = Router({ mergeParams: true });

taskRouter.get('/', validate({ query: listTasksQuerySchema }), asyncHandler(listTasks));
taskRouter.post(
  '/',
  requireTaskEditor,
  requireActiveProject,
  validate({ body: createTaskSchema }),
  asyncHandler(createTask),
);

const oneTask = Router({ mergeParams: true });
oneTask.use(loadTask);

oneTask.get('/', asyncHandler(getTask));
oneTask.patch('/', requireTaskEditor, requireActiveProject, validate({ body: updateTaskSchema }), asyncHandler(updateTask));
oneTask.post('/move', requireTaskEditor, requireActiveProject, validate({ body: moveTaskSchema }), asyncHandler(moveTask));
// Creator or manager: checked in the controller (it needs the task).
oneTask.delete('/', requireTaskEditor, requireActiveProject, asyncHandler(deleteTask));

oneTask.get('/comments', validate({ query: listCommentsQuerySchema }), asyncHandler(listComments));
oneTask.post(
  '/comments',
  requireTaskEditor,
  requireActiveProject,
  validate({ body: commentBodySchema }),
  asyncHandler(createComment),
);
// Author (edit) or author/manager (delete): checked in the controller.
oneTask.patch(
  '/comments/:commentId',
  requireActiveProject,
  validate({ params: commentParamsSchema, body: commentBodySchema }),
  asyncHandler(updateComment),
);
oneTask.delete(
  '/comments/:commentId',
  requireActiveProject,
  validate({ params: commentParamsSchema }),
  asyncHandler(deleteComment),
);

taskRouter.use('/:taskNumber', oneTask);

// --- /labels --------------------------------------------------------------------------------

export const labelRouter = Router({ mergeParams: true });

labelRouter.get('/', asyncHandler(listLabels));
labelRouter.post(
  '/',
  requireProjectManager,
  requireActiveProject,
  validate({ body: createLabelSchema }),
  asyncHandler(createLabel),
);
labelRouter.patch(
  '/:labelId',
  requireProjectManager,
  requireActiveProject,
  validate({ params: labelParamsSchema, body: updateLabelSchema }),
  asyncHandler(updateLabel),
);
labelRouter.delete(
  '/:labelId',
  requireProjectManager,
  requireActiveProject,
  validate({ params: labelParamsSchema }),
  asyncHandler(deleteLabel),
);

// --- /organizations/:orgId/tasks -----------------------------------------------------------

/** Organization-wide task routes (behind requireOrgMember). */
export const orgTaskRouter = Router({ mergeParams: true });

orgTaskRouter.get('/by-key/:taskKey', asyncHandler(getTaskByKey));
