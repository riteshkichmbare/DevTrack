import { Router } from 'express';
import {
  addProjectMember,
  archiveProject,
  createProject,
  deleteProject,
  getProject,
  listProjects,
  removeProjectMember,
  restoreProject,
  suggestProjectKey,
  updateProject,
} from '../controllers/project.controller.js';
import { loadProject, requireActiveProject, requireProjectManager } from '../middleware/loadProject.js';
import { announcementSchema, sendProjectAnnouncement } from '../controllers/announcement.controller.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import { cacheResponse } from '../middleware/cache.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { projectTaskRouter } from './task.routes.js';
import {
  addProjectMemberSchema,
  createProjectSchema,
  keySuggestionQuerySchema,
  listProjectsQuerySchema,
  projectMemberParamsSchema,
  updateProjectSchema,
} from '../validators/project.validators.js';

/**
 * Mounted at /organizations/:orgId/projects, behind requireAuth + requireOrgMember,
 * so every route here is already limited to members of :orgId.
 */
const router = Router({ mergeParams: true });

router.get('/', validate({ query: listProjectsQuerySchema }), cacheResponse(120), asyncHandler(listProjects));
router.post('/', requireRole('project_manager'), validate({ body: createProjectSchema }), asyncHandler(createProject));
// Before '/:projectId', so "key-suggestion" is not read as a project id.
router.get(
  '/key-suggestion',
  requireRole('project_manager'),
  validate({ query: keySuggestionQuerySchema }),
  asyncHandler(suggestProjectKey),
);

/** Everything under /projects/:projectId: loadProject finds it only inside this organization. */
const projectRouter = Router({ mergeParams: true });
projectRouter.use(loadProject);

projectRouter.get('/', asyncHandler(getProject));
projectRouter.patch(
  '/',
  requireProjectManager,
  requireActiveProject,
  validate({ body: updateProjectSchema }),
  asyncHandler(updateProject),
);
projectRouter.post('/archive', requireProjectManager, asyncHandler(archiveProject));
projectRouter.post('/restore', requireProjectManager, asyncHandler(restoreProject));
projectRouter.delete('/', requireRole('admin'), asyncHandler(deleteProject));

projectRouter.post(
  '/members',
  requireProjectManager,
  requireActiveProject,
  validate({ body: addProjectMemberSchema }),
  asyncHandler(addProjectMember),
);
projectRouter.delete(
  '/members/:userId',
  requireProjectManager,
  requireActiveProject,
  validate({ params: projectMemberParamsSchema }),
  asyncHandler(removeProjectMember),
);

projectRouter.post(
  '/announcements',
  requireProjectManager,
  requireActiveProject,
  validate({ body: announcementSchema }),
  asyncHandler(sendProjectAnnouncement),
);
projectRouter.use('/tasks', projectTaskRouter);

router.use('/:projectId', projectRouter);

export default router;
