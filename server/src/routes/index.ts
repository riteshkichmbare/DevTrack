import { Router } from 'express';
import healthRoutes from './health.routes.js';

/**
 * Central router mounted at /api/v1.
 * Add one line per resource as it is built, e.g.:
 *   router.use('/auth', authRoutes);
 *   router.use('/organizations', organizationRoutes);
 */
const router = Router();

router.use('/health', healthRoutes);

export default router;
