import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

export const NOTIFICATION_TYPES = [
  'task_assigned',
  'task_commented',
  'task_status_changed',
  'pr_merged',
  'pr_changes_requested',
  'invited_to_org',
  'added_to_project',
  'announcement',
  'mentioned',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

const NINETY_DAYS_S = 90 * 24 * 60 * 60;

/**
 * Something that happened to work a user cares about ("Priya assigned you WEB-12").
 *
 * The names shown in the message are copied in `data` when it is created, so the list still reads
 * well after a task is renamed or deleted. Old notifications are removed after 90 days.
 */
const notificationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true }, // who it is for
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    actor: { type: Schema.Types.ObjectId, ref: 'User', default: null }, // null for GitHub events
    task: { type: Schema.Types.ObjectId, ref: 'Task', default: null },
    project: { type: Schema.Types.ObjectId, ref: 'Project', default: null },
    data: {
      actorName: { type: String, default: null },
      taskKey: { type: String, default: null },
      taskTitle: { type: String, default: null },
      projectName: { type: String, default: null },
      organizationName: { type: String, default: null },
      status: { type: String, default: null },
      prNumber: { type: Number, default: null },
      prTitle: { type: String, default: null },
      excerpt: { type: String, default: null }, // start of a comment or announcement
      subject: { type: String, default: null }, // announcement subject
    },
    /** Frontend path to open, e.g. /app/o/<org>/projects/<project>/board?task=<task>. */
    link: { type: String, default: null },
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

notificationSchema.index({ user: 1, _id: -1 });
notificationSchema.index({ user: 1, readAt: 1 });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: NINETY_DAYS_S });

export type Notification = InferSchemaType<typeof notificationSchema>;
export type NotificationDocument = HydratedDocument<Notification>;

export const NotificationModel = model('Notification', notificationSchema);
