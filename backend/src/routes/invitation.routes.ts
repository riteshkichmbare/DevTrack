import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import {
  acceptInvitation,
  createInvitation,
  declineInvitation,
  listInvitations,
  previewInvitation,
  revokeInvitation,
} from '../controllers/invitation.controller.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { createInvitationSchema } from '../validators/invitation.validators.js';

/**
 * Mounted at /organizations/:orgId/invitations, inside orgRouter, so requireAuth and
 * requireOrgMember have already run. Only owners and admins manage invitations.
 */
export const orgInvitationRouter = Router({ mergeParams: true });
orgInvitationRouter.use(requireRole('admin'));

// Each invitation sends an email: limit how many one person can send.
const sendLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  keyGenerator: (req) => String(req.user!._id), // always set: requireAuth ran first
  message: {
    success: false,
    error: { code: 'TOO_MANY_REQUESTS', message: 'Too many invitations sent, please try again later' },
  },
});

orgInvitationRouter.get('/', asyncHandler(listInvitations));
orgInvitationRouter.post('/', sendLimiter, validate({ body: createInvitationSchema }), asyncHandler(createInvitation));
orgInvitationRouter.delete('/:invitationId', asyncHandler(revokeInvitation));

/** Mounted at /invitations: the pages people reach from the emailed link. */
const router = Router();

// Anyone with the link may look at it (they may need to log in or register before answering).
router.get('/:token', asyncHandler(previewInvitation));
router.post('/:token/accept', requireAuth, asyncHandler(acceptInvitation));
router.post('/:token/decline', requireAuth, asyncHandler(declineInvitation));

export default router;
