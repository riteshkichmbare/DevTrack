import { Router } from 'express';
import { githubInstallCallback } from '../controllers/githubInstall.controller.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * /api/v1/github: pages GitHub sends the browser to. They answer with redirects to the frontend
 * (not JSON), so they check the login themselves instead of using requireAuth.
 */
const router = Router();
router.get('/callback', asyncHandler(githubInstallCallback));

export default router;
