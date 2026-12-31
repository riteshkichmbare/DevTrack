import { Router } from 'express';
import { getTaskGithubActivity } from '../controllers/github.controller.js';
import { createComment, deleteComment, listComments, updateComment } from '../controllers/comment.controller.js';
import {
  createTask,
  deleteTask,
  getTask,
  getTaskByKey,
  getTaskSummary,
  listTasks,
  moveTask,
  searchTasks,
  updateTask,
} from '../controllers/task.controller.js';
import { getTaskInsights } from '../controllers/insights.controller.js';
import { requireActiveProject } from '../middleware/loadProject.js';
import { loadTask, requireTaskEditor } from '../middleware/loadTask.js';
import { validate } from '../middleware/validate.js';
import { cacheResponse } from '../middleware/cache.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  commentBodySchema,
  commentParamsSchema,
  createTaskSchema,
  insightsQuerySchema,
  listCommentsQuerySchema,
  listTasksQuerySchema,
  moveTaskSchema,
  searchTasksQuerySchema,
  updateTaskSchema,
} from '../validators/task.validators.js';

/*
 * Reading is open to every organization member; every write also needs an active (not archived)
 * project and, except where noted, a project member or manager.
 */

// --- /organizations/:orgId/projects/:projectId/tasks (after loadProject) --------------------

export const projectTaskRouter = Router({ mergeParams: true });

projectTaskRouter.get('/', validate({ query: listTasksQuerySchema }), asyncHandler(listTasks));
projectTaskRouter.post(
  '/',
  requireTaskEditor,
  requireActiveProject,
  validate({ body: createTaskSchema }),
  asyncHandler(createTask),
);

// --- /organizations/:orgId/tasks (behind requireOrgMember) ----------------------------------

export const orgTaskRouter = Router({ mergeParams: true });

// Before '/:taskId', so these words are not read as task ids.
orgTaskRouter.get('/summary', cacheResponse(60), asyncHandler(getTaskSummary));
orgTaskRouter.get('/insights', validate({ query: insightsQuerySchema }), cacheResponse(120), asyncHandler(getTaskInsights));
orgTaskRouter.get('/by-key/:taskKey', asyncHandler(getTaskByKey));
orgTaskRouter.get('/search', validate({ query: searchTasksQuerySchema }), asyncHandler(searchTasks));

/** One task: loadTask finds it only inside this organization and loads its project. */
const oneTask = Router({ mergeParams: true });
oneTask.use(loadTask);

oneTask.get('/', asyncHandler(getTask));
oneTask.get('/github', asyncHandler(getTaskGithubActivity));
oneTask.patch('/', requireTaskEditor, requireActiveProject, validate({ body: updateTaskSchema }), asyncHandler(updateTask));
oneTask.post('/move', requireTaskEditor, requireActiveProject, validate({ body: moveTaskSchema }), asyncHandler(moveTask));
// Creator or manager: checked in the controller (it needs the task).
oneTask.delete('/', requireActiveProject, asyncHandler(deleteTask));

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

orgTaskRouter.use('/:taskId', oneTask);
