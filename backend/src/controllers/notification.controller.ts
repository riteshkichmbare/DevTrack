import type { Request, Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { NotificationModel, type NotificationDocument } from '../models/notification.model.js';
import { UserModel } from '../models/user.model.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { EMAIL_PREFERENCES, notificationMessage } from '../utils/notify.js';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

export const listNotificationsQuerySchema = z.object({
  before: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT),
});

export const emailSettingsSchema = z
  .object(Object.fromEntries(EMAIL_PREFERENCES.map((key) => [key, z.boolean().optional()])) as Record<
    (typeof EMAIL_PREFERENCES)[number],
    z.ZodOptional<z.ZodBoolean>
  >)
  .strict();

function toResponse(n: NotificationDocument) {
  return {
    id: String(n._id),
    type: n.type,
    message: notificationMessage(n.type, n.data ?? {}),
    excerpt: n.data?.excerpt ?? null,
    link: n.link,
    organizationId: String(n.organization),
    organizationName: n.data?.organizationName ?? null,
    read: n.readAt !== null,
    createdAt: n.createdAt,
  };
}

function unreadCount(userId: Types.ObjectId) {
  return NotificationModel.countDocuments({ user: userId, readAt: null });
}

/** GET /notifications?before=<id>&limit=20: mine, newest first, across all my organizations. */
export async function listNotifications(req: Request, res: Response) {
  const { before, limit } = res.locals.validated.query as z.infer<typeof listNotificationsQuerySchema>;
  const userId = req.user!._id;

  const items = await NotificationModel.find({ user: userId, ...(before && { _id: { $lt: before } }) })
    .sort({ _id: -1 })
    .limit(limit + 1);
  const page = items.slice(0, limit);

  sendSuccess(res, {
    notifications: page.map(toResponse),
    unreadCount: await unreadCount(userId),
    nextCursor: items.length > limit ? String(page.at(-1)!._id) : null,
  });
}

/** GET /notifications/unread-count: for the bell's badge. */
export async function getUnreadCount(req: Request, res: Response) {
  sendSuccess(res, { unreadCount: await unreadCount(req.user!._id) });
}

/** POST /notifications/:notificationId/read */
export async function markNotificationRead(req: Request, res: Response) {
  const id = req.params.notificationId;
  if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) throw ApiError.notFound('Notification not found');

  // Filtered by user: someone else's notification is "not found".
  const notification = await NotificationModel.findOne({ _id: id, user: req.user!._id });
  if (!notification) throw ApiError.notFound('Notification not found');
  if (!notification.readAt) {
    notification.readAt = new Date();
    await notification.save();
  }
  sendSuccess(res, { notification: toResponse(notification), unreadCount: await unreadCount(req.user!._id) });
}

/** POST /notifications/read-all */
export async function markAllNotificationsRead(req: Request, res: Response) {
  const result = await NotificationModel.updateMany({ user: req.user!._id, readAt: null }, { $set: { readAt: new Date() } });
  sendSuccess(res, { updated: result.modifiedCount, unreadCount: 0 });
}

async function emailSettings(userId: Types.ObjectId) {
  const user = await UserModel.findById(userId).select('emailNotifications');
  const prefs = user?.emailNotifications;
  return Object.fromEntries(EMAIL_PREFERENCES.map((key) => [key, Boolean(prefs?.[key])]));
}

/** GET /notifications/settings */
export async function getNotificationSettings(req: Request, res: Response) {
  sendSuccess(res, { email: await emailSettings(req.user!._id) });
}

/** PATCH /notifications/settings  { email: { assigned?: boolean, ... } } */
export async function updateNotificationSettings(req: Request, res: Response) {
  const { email } = res.locals.validated.body as { email: z.infer<typeof emailSettingsSchema> };
  const $set = Object.fromEntries(
    Object.entries(email)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [`emailNotifications.${key}`, value]),
  );
  if (Object.keys($set).length > 0) await UserModel.updateOne({ _id: req.user!._id }, { $set });
  sendSuccess(res, { email: await emailSettings(req.user!._id) });
}
