import { Router } from 'express';
import healthRoutes from './health.routes.js';
import authRoutes from './auth.routes.js';
import organizationRoutes from './organization.routes.js';
import invitationRoutes from './invitation.routes.js';
import githubRoutes from './github.routes.js';
import notificationRoutes from './notification.routes.js';

/**
 * Central router mounted at /api/v1.
 * Add one line per resource as it is built, e.g.:
 *   router.use('/auth', authRoutes);
 *   router.use('/organizations', organizationRoutes);
 */
const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/organizations', organizationRoutes);
router.use('/invitations', invitationRoutes);
router.use('/github', githubRoutes);
router.use('/notifications', notificationRoutes);

export default router;
