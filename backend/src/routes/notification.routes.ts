import { Router } from 'express';
import { z } from 'zod';
import {
  emailSettingsSchema,
  getNotificationSettings,
  getUnreadCount,
  listNotifications,
  listNotificationsQuerySchema,
  markAllNotificationsRead,
  markNotificationRead,
  updateNotificationSettings,
} from '../controllers/notification.controller.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/** /api/v1/notifications: the logged-in user's own notifications, across all their organizations. */
const router = Router();
router.use(requireAuth);

router.get('/', validate({ query: listNotificationsQuerySchema }), asyncHandler(listNotifications));
router.get('/unread-count', asyncHandler(getUnreadCount));
router.post('/read-all', asyncHandler(markAllNotificationsRead));
router.get('/settings', asyncHandler(getNotificationSettings));
router.patch(
  '/settings',
  validate({ body: z.object({ email: emailSettingsSchema }).strict() }),
  asyncHandler(updateNotificationSettings),
);
router.post('/:notificationId/read', asyncHandler(markNotificationRead));

export default router;
