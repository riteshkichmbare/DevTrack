import type { Types } from 'mongoose';
import { ActivityModel, type ActivityDocument, type ActivityType } from '../models/activity.model.js';
import type { TaskPriority, TaskStatus } from '../models/task.model.js';
import { emitToProject } from '../realtime/io.js';
import { logger } from './logger.js';
import { STATUS_LABELS } from './notify.js';
import { toPersonOrNull } from './publicUser.js';

type Id = Types.ObjectId | string;

/** The newest entries returned with a task; older ones are counted, not sent. */
export const ACTIVITY_PAGE = 200;

export interface ActivityInput {
  organization: Id;
  project: Id;
  task: Id;
  /** null for GitHub events */
  actor: { _id: Types.ObjectId; name: string } | null;
  type: ActivityType;
  from?: string | null;
  to?: string | null;
}

/** The fields whose changes are recorded, as display text. */
export interface TaskSnapshot {
  status: TaskStatus;
  assigneeId: string | null;
  assigneeName: string | null;
  priority: TaskPriority;
  points: number | null;
  dueDate: string | null; // YYYY-MM-DD
  title: string;
  labels: string[];
  description: string;
}

const PRIORITY_LABELS: Record<TaskPriority, string> = { low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent' };
const clip = (text: string | null) => (text && text.length > 300 ? `${text.slice(0, 297)}...` : text);

/** What changed between two snapshots, one entry per field, always in the same order. */
export function taskChanges(before: TaskSnapshot, after: TaskSnapshot): { type: ActivityType; from: string | null; to: string | null }[] {
  const changes: { type: ActivityType; from: string | null; to: string | null }[] = [];
  if (before.status !== after.status) changes.push({ type: 'status', from: STATUS_LABELS[before.status], to: STATUS_LABELS[after.status] });
  if (before.assigneeId !== after.assigneeId) changes.push({ type: 'assignee', from: before.assigneeName, to: after.assigneeName });
  if (before.priority !== after.priority) changes.push({ type: 'priority', from: PRIORITY_LABELS[before.priority], to: PRIORITY_LABELS[after.priority] });
  if (before.points !== after.points) {
    changes.push({ type: 'points', from: before.points === null ? null : String(before.points), to: after.points === null ? null : String(after.points) });
  }
  if (before.dueDate !== after.dueDate) changes.push({ type: 'due_date', from: before.dueDate, to: after.dueDate });
  if (before.title !== after.title) changes.push({ type: 'title', from: clip(before.title), to: clip(after.title) });
  if (before.labels.join('\u0000') !== after.labels.join('\u0000')) {
    changes.push({ type: 'labels', from: before.labels.join(', ') || null, to: after.labels.join(', ') || null });
  }
  if (before.description !== after.description) changes.push({ type: 'description', from: null, to: null });
  return changes;
}

/**
 * Saves history entries and tells anyone with those tasks open. Never throws: a history problem
 * must not fail the change that caused it.
 */
export async function recordActivity(entries: ActivityInput[], exceptSocketId?: string | null): Promise<void> {
  if (entries.length === 0) return;
  try {
    await ActivityModel.insertMany(
      entries.map((e) => ({
        organization: e.organization,
        project: e.project,
        task: e.task,
        actor: e.actor?._id ?? null,
        actorName: e.actor?.name ?? null,
        type: e.type,
        from: clip(e.from ?? null),
        to: clip(e.to ?? null),
      })),
    );
    const seen = new Set<string>();
    for (const e of entries) {
      const key = `${String(e.project)}:${String(e.task)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      emitToProject(String(e.project), 'activity:created', { projectId: String(e.project), taskId: String(e.task) }, exceptSocketId);
    }
  } catch (err) {
    logger.error('Failed to record activity:', err instanceof Error ? err.message : err);
  }
}

/** The task's newest entries (oldest first, for a timeline) and how many there are in all. */
export async function taskActivity(taskId: Id) {
  const [docs, total] = await Promise.all([
    ActivityModel.find({ task: taskId })
      .sort({ createdAt: -1, _id: -1 })
      .limit(ACTIVITY_PAGE)
      .populate({ path: 'actor', select: 'name avatarUrl email' }),
    ActivityModel.countDocuments({ task: taskId }),
  ]);
  return { activity: docs.reverse().map(activityToResponse), activityTotal: total };
}

function activityToResponse(doc: ActivityDocument) {
  const person = toPersonOrNull(doc.actor);
  // The name as it was at the time; the current account (if it still exists) only gives the picture.
  const name = doc.actorName ?? person?.name ?? null;
  const actor = name ? { userId: person?.userId ?? null, name, avatarUrl: person?.avatarUrl ?? null } : null; // null: GitHub
  return { id: String(doc._id), type: doc.type, from: doc.from ?? null, to: doc.to ?? null, actor, createdAt: doc.createdAt };
}
