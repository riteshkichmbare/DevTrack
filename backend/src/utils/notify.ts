import type { Types } from 'mongoose';
import { env } from '../config/env.js';
import { NotificationModel, type NotificationType } from '../models/notification.model.js';
import type { ProjectDocument } from '../models/project.model.js';
import type { TaskDocument, TaskStatus } from '../models/task.model.js';
import { UserModel } from '../models/user.model.js';
import { notificationEmail } from './emailTemplates.js';
import { logger } from './logger.js';
import { mailer, type EmailMessage } from './mailer.js';
import { emitToUser } from '../realtime/io.js';

/** The email preferences a user can turn on or off (in-app notifications are always on). */
export const EMAIL_PREFERENCES = ['assigned', 'comments', 'statusChanges', 'pullRequests', 'projectAdded', 'announcements'] as const;
export type EmailPreference = (typeof EMAIL_PREFERENCES)[number];

/** null: never emailed (an invitation already has its own email). */
const EMAIL_PREFERENCE_FOR: Record<NotificationType, EmailPreference | null> = {
  task_assigned: 'assigned',
  task_commented: 'comments',
  task_status_changed: 'statusChanges',
  pr_merged: 'pullRequests',
  pr_changes_requested: 'pullRequests',
  invited_to_org: null,
  added_to_project: 'projectAdded',
  announcement: 'announcements',
  mentioned: null, // in-app only for now
};

export const STATUS_LABELS: Record<TaskStatus, string> = {
  backlog: 'Backlog',
  todo: 'To Do',
  in_progress: 'In Progress',
  in_review: 'In Review',
  completed: 'Completed',
  blocked: 'Blocked',
};

type NotificationData = Partial<{
  actorName: string | null;
  taskKey: string | null;
  taskTitle: string | null;
  projectName: string | null;
  organizationName: string | null;
  status: string | null;
  prNumber: number | null;
  prTitle: string | null;
  excerpt: string | null;
  subject: string | null;
}>;

/** The sentence shown in the bell and used as the email subject. */
export function notificationMessage(type: NotificationType, data: NotificationData): string {
  const who = data.actorName ?? 'Someone';
  const task = data.taskTitle ? `${data.taskKey}: ${data.taskTitle}` : (data.taskKey ?? 'a task');
  switch (type) {
    case 'task_assigned':
      return `${who} assigned you ${task}`;
    case 'task_commented':
      return `${who} commented on ${task}`;
    case 'task_status_changed':
      return `${who} moved ${data.taskKey ?? 'a task'} to ${STATUS_LABELS[data.status as TaskStatus] ?? data.status}`;
    case 'pr_merged':
      return `Pull request #${data.prNumber} "${data.prTitle}" for ${data.taskKey} was merged`;
    case 'pr_changes_requested':
      return `Changes were requested on pull request #${data.prNumber} for ${data.taskKey}`;
    case 'invited_to_org':
      return `${who} invited you to join ${data.organizationName}. Open the invitation email to accept it.`;
    case 'added_to_project':
      return `${who} added you to the project ${data.projectName}`;
    case 'mentioned':
      return `${who} mentioned you on ${task}`;
    case 'announcement':
      return `${who} announced to ${data.projectName ?? data.organizationName}: ${data.subject}`;
  }
}

export function taskLink(organization: Types.ObjectId | string, project: Types.ObjectId | string, task: Types.ObjectId | string) {
  return `/app/o/${String(organization)}/projects/${String(project)}/board?task=${String(task)}`;
}

export function taskKey(project: Pick<ProjectDocument, 'key'>, task: Pick<TaskDocument, 'number'>) {
  return `${project.key}-${task.number}`;
}

export interface NotifyInput {
  type: NotificationType;
  recipients: (Types.ObjectId | string | null | undefined)[];
  /** Who did it: never notified about their own action. Null for GitHub events. */
  actor?: { _id: Types.ObjectId; name: string } | null;
  organization: Types.ObjectId | string;
  task?: Types.ObjectId | string | null;
  project?: Types.ObjectId | string | null;
  data?: NotificationData;
  link?: string | null;
  /**
   * Which email setting decides whether this is emailed, instead of the type's usual one (null: never).
   * A mention of the task's assignee or creator is emailed like the comment email they'd otherwise get.
   */
  emailPreference?: EmailPreference | null;
  /** A custom email instead of the standard notification email (announcements carry the whole message). */
  buildEmail?: (recipient: { email: string; name: string }, links: { link: string | null; settingsLink: string }) => EmailMessage;
}

/**
 * Saves a notification for each recipient (except the actor) and emails the ones who turned that
 * email type on. Never throws: a notification problem must not break the action that caused it.
 */
export async function notify(input: NotifyInput): Promise<void> {
  try {
    const actorId = input.actor ? String(input.actor._id) : null;
    const recipientIds = [...new Set(input.recipients.filter(Boolean).map(String))].filter((id) => id !== actorId);
    if (recipientIds.length === 0) return;

    const data = { ...input.data, actorName: input.actor?.name ?? input.data?.actorName ?? null };
    const docs = await NotificationModel.insertMany(
      recipientIds.map((user) => ({
        user,
        organization: input.organization,
        type: input.type,
        actor: input.actor?._id ?? null,
        task: input.task ?? null,
        project: input.project ?? null,
        data,
        link: input.link ?? null,
      })),
    );

    // The bell updates at once for anyone online.
    for (const doc of docs) emitToUser(String(doc.user), 'notification:created', { id: String(doc._id) });

    const preference = input.emailPreference !== undefined ? input.emailPreference : EMAIL_PREFERENCE_FOR[input.type];
    if (!preference || docs.length === 0) return;

    const users = await UserModel.find({ _id: { $in: recipientIds } }).select('name email emailNotifications');
    const message = notificationMessage(input.type, data);
    const link = input.link ? `${env.CLIENT_URL}${input.link}` : null;
    const settingsLink = `${env.CLIENT_URL}/app/settings/profile`;
    for (const user of users) {
      if (!user.emailNotifications?.[preference]) continue;
      // In the background: the request does not wait for the email provider.
      mailer
        .send(
          input.buildEmail
            ? input.buildEmail({ email: user.email, name: user.name }, { link, settingsLink })
            : notificationEmail(user.email, user.name, message, { detail: data.excerpt, link, settingsLink }),
        )
        .catch((err: unknown) => logger.error(`Failed to send ${input.type} email:`, err instanceof Error ? err.message : err));
    }
  } catch (err) {
    logger.error(`Failed to create ${input.type} notifications:`, err instanceof Error ? err.message : err);
  }
}
