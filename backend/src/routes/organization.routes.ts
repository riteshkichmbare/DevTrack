import { Router } from 'express';
import {
  createOrganization,
  getOrganization,
  listMembers,
  listOrganizations,
  switchOrganization,
  updateOrganization,
} from '../controllers/organization.controller.js';
import { removeMember, updateMemberRole } from '../controllers/member.controller.js';
import { announcementSchema, sendOrganizationAnnouncement } from '../controllers/announcement.controller.js';
import {
  disconnectGithubInstallation,
  getGithubConnection,
  startGithubInstall,
} from '../controllers/githubInstall.controller.js';
import { orgInvitationRouter } from './invitation.routes.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireOrgMember } from '../middleware/requireOrgMember.js';
import { invalidateCacheOnWrite } from '../middleware/cache.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import projectRoutes from './project.routes.js';
import { orgTaskRouter } from './task.routes.js';
import { createOrganizationSchema, updateOrganizationSchema } from '../validators/organization.validators.js';
import { updateMemberRoleSchema } from '../validators/invitation.validators.js';

const router = Router();
router.use(requireAuth);

router.get('/', asyncHandler(listOrganizations));
router.post('/', validate({ body: createOrganizationSchema }), asyncHandler(createOrganization));

/**
 * Everything under /organizations/:orgId. requireOrgMember runs first for ALL of these routes,
 * so anything mounted here later (projects, tasks...) is automatically limited to members:
 *   orgRouter.use('/projects', projectRoutes);
 */
export const orgRouter = Router({ mergeParams: true });
orgRouter.use(requireOrgMember);
// Any successful change in the organization clears its cached reads (see middleware/cache.ts).
orgRouter.use(invalidateCacheOnWrite);

orgRouter.get('/', getOrganization);
orgRouter.patch('/', requireRole('admin'), validate({ body: updateOrganizationSchema }), asyncHandler(updateOrganization));
orgRouter.post('/switch', asyncHandler(switchOrganization));
orgRouter.get('/members', asyncHandler(listMembers));
orgRouter.patch(
  '/members/:userId',
  requireRole('admin'),
  validate({ body: updateMemberRoleSchema }),
  asyncHandler(updateMemberRole),
);
// Admins remove others; any member may remove themselves (leave). Checked in the controller.
orgRouter.delete('/members/:userId', asyncHandler(removeMember));
orgRouter.use('/invitations', orgInvitationRouter);
orgRouter.use('/projects', projectRoutes);
orgRouter.use('/tasks', orgTaskRouter);
orgRouter.post(
  '/announcements',
  requireRole('admin'),
  validate({ body: announcementSchema }),
  asyncHandler(sendOrganizationAnnouncement),
);
orgRouter.get('/github', asyncHandler(getGithubConnection));
orgRouter.post('/github/install', requireRole('admin'), asyncHandler(startGithubInstall));
orgRouter.delete('/github/installations/:installationId', requireRole('admin'), asyncHandler(disconnectGithubInstallation));

router.use('/:orgId', orgRouter);

export default router;
