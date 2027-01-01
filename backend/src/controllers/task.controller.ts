import { notify, taskKey, taskLink } from '../utils/notify.js';
import { emitToProject, socketIdFrom } from '../realtime/io.js';
import type { Request, Response } from 'express';
import type { Types } from 'mongoose';
import { CommentModel } from '../models/comment.model.js';
import { UserModel } from '../models/user.model.js';
import { recordActivity, taskActivity, taskChanges, type TaskSnapshot } from '../utils/activity.js';
import { ProjectModel, type ProjectDocument } from '../models/project.model.js';
import { TASK_STATUSES, TaskModel, type TaskDocument, type TaskPoints, type TaskStatus } from '../models/task.model.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { canDeleteTask, isProjectMember } from '../utils/projectPermissions.js';
import { PUBLIC_USER_FIELDS, toPersonOrNull } from '../utils/publicUser.js';
import { MIN_GAP, POSITION_GAP, positionAtEnd, positionBetween } from '../utils/taskPosition.js';
import { deleteTaskContent } from '../utils/taskCleanup.js';
import { runInTransaction } from '../utils/transaction.js';
import {
  TASK_KEY_PATTERN,
  type CreateTaskInput,
  type ListTasksQuery,
  type MoveTaskInput,
  type SearchTasksQuery,
  type UpdateTaskInput,
} from '../validators/task.validators.js';
import { commentToResponse } from './comment.controller.js';

// --- Helpers -------------------------------------------------------------------------------

const TASK_POPULATE = [
  { path: 'assignee', select: PUBLIC_USER_FIELDS },
  { path: 'createdBy', select: PUBLIC_USER_FIELDS },
  { path: 'checklist.doneBy', select: 'name' },
];

/** The id of a reference, whether it is populated or not. */
function idOf(value: unknown): string {
  if (value && typeof value === 'object' && '_id' in value) return String((value as { _id: unknown })._id);
  return String(value);
}

function toDay(date: Date | null | undefined): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

/** The task as anyone viewing the project sees it (no per-viewer fields). Call after populating TASK_POPULATE. */
export function taskToPublic(task: TaskDocument, project: ProjectDocument) {
  const createdBy = toPersonOrNull(task.createdBy) ?? {
    userId: idOf(task.createdBy),
    name: 'Former member',
    email: '',
    avatarUrl: null,
  };

  return {
    id: String(task._id),
    projectId: String(task.project),
    organizationId: String(task.organization),
    key: `${project.key}-${task.number}`,
    number: task.number,
    title: task.title,
    description: task.description ?? '',
    status: task.status,
    priority: task.priority,
    points: (task.points ?? null) as TaskPoints | null,
    position: task.position,
    assignee: toPersonOrNull(task.assignee),
    dueDate: toDay(task.dueDate),
    labels: [...task.labels],
    createdBy,
    commentCount: task.commentCount,
    checklist: (task.checklist ?? []).map((item) => {
      const by = item.doneBy as unknown as { _id: unknown; name?: string } | null;
      return {
        id: String(item._id),
        text: item.text,
        done: item.done,
        doneBy: by && typeof by === 'object' && 'name' in by ? { userId: String(by._id), name: by.name ?? '' } : null,
        doneAt: item.doneAt ?? null,
      };
    }),
    completedAt: task.completedAt ?? null,
    statusChangedAt: task.statusChangedAt ?? null,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
}

/** The task as this viewer sees it. Call after populating TASK_POPULATE. */
export function taskToResponse(task: TaskDocument, project: ProjectDocument, req: Request) {
  return {
    ...taskToPublic(task, project),
    canDelete: canDeleteTask(req.membership!.role, req.user!._id, project, { createdBy: idOf(task.createdBy) }),
  };
}

/** The fields whose changes go into the task's history, as display text. */
function snapshot(task: TaskDocument, assigneeName: string | null): TaskSnapshot {
  return {
    status: task.status,
    assigneeId: refId(task.assignee),
    assigneeName,
    priority: task.priority,
    points: task.points ?? null,
    dueDate: toDay(task.dueDate),
    title: task.title,
    labels: [...task.labels],
    description: task.description ?? '',
  };
}

/** Names for the people in the history, looked up only when the assignee changed. */
async function namesOf(...ids: (string | null)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (wanted.length === 0) return new Map();
  const users = await UserModel.find({ _id: { $in: wanted } }).select('name');
  return new Map(users.map((u) => [String(u._id), u.name]));
}

/** Records what changed between `before` and the saved task. */
async function recordChanges(req: Request, task: TaskDocument, before: ReturnType<typeof snapshotInputs>) {
  try {
    await recordChangesUnsafe(req, task, before);
  } catch (err) {
    // History must never fail the change itself.
    logger.error('Failed to record task changes:', err instanceof Error ? err.message : err);
  }
}

async function recordChangesUnsafe(req: Request, task: TaskDocument, before: ReturnType<typeof snapshotInputs>) {
  const afterAssignee = refId(task.assignee);
  const names = before.assigneeId !== afterAssignee ? await namesOf(before.assigneeId, afterAssignee) : new Map<string, string>();
  const name = (id: string | null) => (id ? (names.get(id) ?? 'a former member') : null);
  const from = { ...before.snapshot, assigneeName: before.assigneeId === afterAssignee ? null : name(before.assigneeId) };
  const to = snapshot(task, before.assigneeId === afterAssignee ? null : name(afterAssignee));
  const changes = taskChanges(from, to);
  await recordActivity(
    changes.map((c) => ({ organization: task.organization, project: task.project, task: task._id, actor: req.user!, ...c })),
    socketIdFrom(req),
  );
}

/** Taken before applying changes; the assignee name is looked up later only if it changed. */
function snapshotInputs(task: TaskDocument) {
  return { assigneeId: refId(task.assignee), snapshot: snapshot(task, null) };
}

/** The id in a ref that may or may not be populated. */
function refId(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === 'object' && '_id' in value) return String((value as { _id: unknown })._id);
  return String(value);
}

/** Who did it, the task, and where it lives: shared by every task notification. */
function taskNotice(req: Request, task: TaskDocument) {
  const project = req.project!;
  return {
    actor: req.user!,
    organization: project.organization,
    task: task._id,
    project: project._id,
    data: { taskKey: taskKey(project, task), taskTitle: task.title, projectName: project.name, organizationName: req.organization?.name ?? null },
    link: taskLink(project.organization, project._id, task._id),
  };
}

export async function respondWithTask(res: Response, req: Request, task: TaskDocument, status = 200) {
  // Checklist items and the comment count change through their own atomic updates, so the task
  // loaded at the start of this request may be older than the database: send what is stored now.
  const stored = await TaskModel.findById(task._id).select('checklist commentCount').lean();
  if (stored) task.set({ checklist: stored.checklist, commentCount: stored.commentCount });
  await task.populate(TASK_POPULATE);
  sendSuccess(res, { task: taskToResponse(task, req.project!, req) }, status);
}

/** Tells everyone else viewing the project. Call after respondWithTask (the task is populated). */
export function broadcastTask(req: Request, task: TaskDocument, event: 'task:created' | 'task:updated', renumbered = false) {
  const projectId = String(task.project);
  const payload = { projectId, task: taskToPublic(task, req.project!), ...(event === 'task:updated' ? { renumbered } : {}) };
  emitToProject(projectId, event, payload, socketIdFrom(req));
}

function assertAssignable(project: ProjectDocument, userId: string) {
  if (!isProjectMember(userId, project)) {
    throw ApiError.badRequest('The assignee must be a member of this project');
  }
}

/** Highest position in a column (or null if it is empty), ignoring `exceptId`. */
async function lastPosition(projectId: Types.ObjectId, status: TaskStatus, exceptId?: Types.ObjectId) {
  const last = await TaskModel.findOne({ project: projectId, status, ...(exceptId && { _id: { $ne: exceptId } }) })
    .sort({ position: -1 })
    .select('position');
  return last?.position ?? null;
}

/** Status change: records when it happened, and when the task was completed (dashboard and Month 3 rules). */
function applyStatus(task: TaskDocument, status: TaskStatus) {
  if (task.status === status) return;
  task.status = status;
  task.statusChangedAt = new Date();
  task.completedAt = status === 'completed' ? new Date() : null;
}

/** Renumbers a column 1000, 2000, 3000... in its current order (when positions get too close). */
async function renumberColumn(projectId: Types.ObjectId, status: TaskStatus, exceptId?: Types.ObjectId) {
  const tasks = await TaskModel.find({ project: projectId, status, ...(exceptId && { _id: { $ne: exceptId } }) })
    .sort({ position: 1, number: 1 })
    .select('_id');
  if (tasks.length === 0) return;
  await TaskModel.bulkWrite(
    tasks.map((t, i) => ({
      updateOne: { filter: { _id: t._id }, update: { $set: { position: (i + 1) * POSITION_GAP } } },
    })),
  );
}

/** True if a neighbour of `task` in its column sits closer than MIN_GAP (or at the same position). */
async function tooCloseToNeighbour(task: TaskDocument): Promise<boolean> {
  const near = await TaskModel.exists({
    project: task.project,
    status: task.status,
    _id: { $ne: task._id },
    position: { $gt: task.position - MIN_GAP, $lt: task.position + MIN_GAP },
  });
  return Boolean(near);
}

/**
 * Where to drop `task` in column `status` for /move: between `beforeId` (above) and `afterId`
 * (below). Only one is needed; the other neighbour is looked up. Null when there is no room left.
 */
async function dropPosition(task: TaskDocument, input: MoveTaskInput): Promise<number | null> {
  const column = { project: task.project, status: input.status };
  const neighbour = async (id: string) => {
    if (id === String(task._id)) throw ApiError.badRequest('A task cannot be placed next to itself');
    const found = await TaskModel.findOne({ ...column, _id: id }).select('position');
    if (!found) throw ApiError.badRequest('beforeId and afterId must be tasks in the target column');
    return found.position;
  };
  const others = { ...column, _id: { $ne: task._id } };

  let above: number | null = null;
  let below: number | null = null;

  if (input.beforeId) {
    above = await neighbour(input.beforeId);
    if (input.afterId) {
      below = await neighbour(input.afterId);
    } else {
      const next = await TaskModel.findOne({ ...others, position: { $gt: above } }).sort({ position: 1 });
      below = next?.position ?? null;
    }
  } else if (input.afterId) {
    below = await neighbour(input.afterId);
    const prev = await TaskModel.findOne({ ...others, position: { $lt: below } }).sort({ position: -1 });
    above = prev?.position ?? null;
  } else {
    above = await lastPosition(task.project, input.status, task._id);
  }

  return positionBetween(above, below);
}

function escapeRegex(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const STATUS_ORDER = new Map(TASK_STATUSES.map((s, i) => [s, i]));

/** Midnight UTC today. A task is overdue when its due day is before this. */
function startOfTodayUtc(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/** Monday 00:00 UTC of the current week. */
function startOfWeekUtc(now = new Date()) {
  const day = startOfTodayUtc(now);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day;
}

// --- Handlers ------------------------------------------------------------------------------

/** GET /projects/:projectId/tasks: the whole board, sorted by status (board order) then position. */
export async function listTasks(req: Request, res: Response) {
  const query = res.locals.validated.query as ListTasksQuery;
  const project = req.project!;

  const filter: Record<string, unknown> = { organization: req.organization!._id, project: project._id };
  if (query.status) filter.status = query.status;
  if (query.priority) filter.priority = query.priority;
  if (query.assignee === 'me') filter.assignee = req.user!._id;
  else if (query.assignee === 'none') filter.assignee = null;
  else if (query.assignee) filter.assignee = query.assignee;
  if (query.label) filter.labels = { $regex: `^${escapeRegex(query.label)}$`, $options: 'i' };
  if (query.q) {
    // "login", "42" or "DT-42"
    const or: Record<string, unknown>[] = [{ title: { $regex: escapeRegex(query.q), $options: 'i' } }];
    const number = query.q.match(/^(?:[A-Za-z][A-Za-z0-9]*-)?(\d{1,9})$/);
    if (number) or.push({ number: Number(number[1]) });
    filter.$or = or;
  }

  // Not paginated: the board needs every task. The cap only protects the server.
  const tasks = await TaskModel.find(filter).limit(5000).populate(TASK_POPULATE);
  tasks.sort(
    (a, b) =>
      STATUS_ORDER.get(a.status)! - STATUS_ORDER.get(b.status)! || a.position - b.position || a.number - b.number,
  );
  sendSuccess(res, { tasks: tasks.map((t) => taskToResponse(t, project, req)) });
}

/** POST /projects/:projectId/tasks: gets the next number (DT-43) and goes to the bottom of its column. */
export async function createTask(req: Request, res: Response) {
  const input = res.locals.validated.body as CreateTaskInput;
  const project = req.project!;

  if (input.assigneeId) assertAssignable(project, input.assigneeId);

  // Atomic: two tasks created at the same moment can never get the same number.
  const counter = await ProjectModel.findOneAndUpdate(
    { _id: project._id, organization: project.organization },
    { $inc: { taskCounter: 1 } },
    { returnDocument: 'after', projection: { taskCounter: 1 } },
  );
  if (!counter) throw ApiError.notFound('Project not found');

  const status = input.status ?? 'todo';
  const task = await TaskModel.create({
    organization: project.organization,
    project: project._id,
    number: counter.taskCounter,
    title: input.title,
    description: input.description ?? '',
    status,
    priority: input.priority ?? 'medium',
    points: input.points ?? null,
    assignee: input.assigneeId ?? null,
    labels: input.labels ?? [],
    dueDate: input.dueDate ?? null,
    position: positionAtEnd(await lastPosition(project._id, status)),
    completedAt: status === 'completed' ? new Date() : null,
    createdBy: req.user!._id,
  });

  if (task.assignee) await notify({ type: 'task_assigned', recipients: [task.assignee], ...taskNotice(req, task) });
  await recordActivity([{ organization: task.organization, project: task.project, task: task._id, actor: req.user!, type: 'created' }], socketIdFrom(req));
  await respondWithTask(res, req, task, 201);
  broadcastTask(req, task, 'task:created');
}

/** GET /tasks/:taskId: the task and its latest 1000 comments, oldest first. */
export async function getTask(req: Request, res: Response) {
  const task = req.task!;
  const comments = await CommentModel.find({ task: task._id, organization: req.organization!._id })
    .sort({ _id: -1 })
    .limit(1000)
    .populate({ path: 'author', select: PUBLIC_USER_FIELDS });
  comments.reverse();

  await task.populate(TASK_POPULATE);
  sendSuccess(res, {
    task: taskToResponse(task, req.project!, req),
    comments: comments.map((c) => commentToResponse(c, req)),
    ...(await taskActivity(task._id)),
  });
}

/**
 * PATCH /tasks/:taskId. A drag sends `status` and `position` (chosen by the client between the new
 * neighbours). If that lands too close to a neighbour, the column is renumbered; the client refetches.
 * `status` without `position` puts the task at the bottom of the new column.
 */
export async function updateTask(req: Request, res: Response) {
  const input = res.locals.validated.body as UpdateTaskInput;
  const project = req.project!;
  const task = req.task!;
  const previousAssignee = refId(task.assignee);
  const previousStatus = task.status;
  const before = snapshotInputs(task);

  if (input.title !== undefined) task.title = input.title;
  if (input.description !== undefined) task.description = input.description;
  if (input.priority !== undefined) task.priority = input.priority;
  if (input.points !== undefined) task.points = input.points;
  if (input.dueDate !== undefined) task.dueDate = input.dueDate;
  if (input.labels !== undefined) task.labels = input.labels;

  if (input.assigneeId !== undefined) {
    if (input.assigneeId !== null) assertAssignable(project, input.assigneeId);
    task.set('assignee', input.assigneeId);
  }

  if (input.position !== undefined) {
    task.position = input.position;
  } else if (input.status !== undefined && input.status !== task.status) {
    task.position = positionAtEnd(await lastPosition(project._id, input.status, task._id));
  }
  if (input.status !== undefined) applyStatus(task, input.status);

  await task.save();

  let renumbered = false;
  if (input.position !== undefined && (await tooCloseToNeighbour(task))) {
    renumbered = true;
    await renumberColumn(task.project, task.status);
    const fresh = await TaskModel.findById(task._id).select('position');
    task.position = fresh!.position;
  }

  const assignee = refId(task.assignee);
  if (assignee && assignee !== previousAssignee) {
    await notify({ type: 'task_assigned', recipients: [assignee], ...taskNotice(req, task) });
  }
  if (task.status !== previousStatus && assignee) {
    const notice = taskNotice(req, task);
    await notify({ type: 'task_status_changed', recipients: [assignee], ...notice, data: { ...notice.data, status: task.status } });
  }
  // Before answering: the client reloads the open task as soon as it has the answer.
  await recordChanges(req, task, before);
  await respondWithTask(res, req, task);
  broadcastTask(req, task, 'task:updated', renumbered);
}

/** POST /tasks/:taskId/move: like a PATCH drag, but the server works out the position from the neighbours. */
export async function moveTask(req: Request, res: Response) {
  const input = res.locals.validated.body as MoveTaskInput;
  const task = req.task!;
  const previousStatus = task.status;
  const before = snapshotInputs(task);

  let renumbered = false;
  let position = await dropPosition(task, input);
  if (position === null) {
    renumbered = true;
    await renumberColumn(task.project, input.status, task._id);
    position = await dropPosition(task, input);
    // Still no room after renumbering: beforeId is not above afterId.
    if (position === null) throw ApiError.badRequest('beforeId must be the task just above afterId');
  }

  task.position = position;
  applyStatus(task, input.status);
  await task.save();

  const assignee = refId(task.assignee);
  if (task.status !== previousStatus && assignee) {
    const notice = taskNotice(req, task);
    await notify({ type: 'task_status_changed', recipients: [assignee], ...notice, data: { ...notice.data, status: task.status } });
  }
  // Before answering: the client reloads the open task as soon as it has the answer.
  await recordChanges(req, task, before);
  await respondWithTask(res, req, task);
  broadcastTask(req, task, 'task:updated', renumbered);
}

/** DELETE /tasks/:taskId (its creator or a manager). Its number is not reused. */
export async function deleteTask(req: Request, res: Response) {
  const task = req.task!;
  if (!canDeleteTask(req.membership!.role, req.user!._id, req.project!, task)) {
    throw ApiError.forbidden("Only the task's creator, owners, admins and the project lead can delete it");
  }

  await runInTransaction((session) => deleteTaskContent(task._id, session));
  sendSuccess(res, null);
  emitToProject(String(task.project), 'task:deleted', { projectId: String(task.project), taskId: String(task._id) }, socketIdFrom(req));
}

/**
 * GET /tasks/by-key/:taskKey: finds "DT-42" in this organization.
 * For links and search now, and for GitHub commit messages in Month 2.
 */
export async function getTaskByKey(req: Request, res: Response) {
  const match = String(req.params.taskKey ?? '').toUpperCase().match(TASK_KEY_PATTERN);
  if (!match) throw ApiError.notFound('Task not found');
  const [, key, number] = match;

  const organizationId = req.organization!._id;
  const project = await ProjectModel.findOne({ organization: organizationId, key });
  if (!project) throw ApiError.notFound('Task not found');
  const task = await TaskModel.findOne({ organization: organizationId, project: project._id, number: Number(number) });
  if (!task) throw ApiError.notFound('Task not found');

  await task.populate(TASK_POPULATE);
  sendSuccess(res, {
    task: taskToResponse(task, project, req),
    project: { id: String(project._id), key: project.key, name: project.name, status: project.status },
  });
}

type Counts = { open: number; overdue: number; assignedToMe: number; completedThisWeek: number };

/**
 * GET /tasks/summary: numbers for the dashboard cards, over the organization's ACTIVE projects.
 * Open = not completed. Overdue = open with a due day before today (UTC). "This week" starts
 * Monday 00:00 UTC. assignedToMe counts open tasks only.
 */
export async function getTaskSummary(req: Request, res: Response) {
  const organizationId = req.organization!._id;
  const today = startOfTodayUtc();
  const weekStart = startOfWeekUtc();

  const projects = await ProjectModel.find({ organization: organizationId, status: 'active' })
    .collation({ locale: 'en', strength: 2 })
    .sort({ name: 1 })
    .select('name key');

  const open = { $ne: ['$status', 'completed'] };
  const rows: (Counts & { _id: Types.ObjectId })[] = await TaskModel.aggregate([
    { $match: { organization: organizationId, project: { $in: projects.map((p) => p._id) } } },
    {
      $group: {
        _id: '$project',
        open: { $sum: { $cond: [open, 1, 0] } },
        // `$ne null` matters: in MongoDB null sorts before every date.
        overdue: { $sum: { $cond: [{ $and: [open, { $ne: ['$dueDate', null] }, { $lt: ['$dueDate', today] }] }, 1, 0] } },
        assignedToMe: { $sum: { $cond: [{ $and: [open, { $eq: ['$assignee', req.user!._id] }] }, 1, 0] } },
        completedThisWeek: {
          $sum: { $cond: [{ $and: [{ $eq: ['$status', 'completed'] }, { $gte: ['$completedAt', weekStart] }] }, 1, 0] },
        },
      },
    },
  ]);

  const byId = new Map(rows.map((r) => [String(r._id), r]));
  const zero: Counts = { open: 0, overdue: 0, assignedToMe: 0, completedThisWeek: 0 };
  const byProject = projects.map((p) => {
    const row = byId.get(String(p._id));
    const counts: Counts = row
      ? { open: row.open, overdue: row.overdue, assignedToMe: row.assignedToMe, completedThisWeek: row.completedThisWeek }
      : { ...zero };
    return { projectId: String(p._id), name: p.name, key: p.key, ...counts };
  });

  const total = byProject.reduce<Counts>(
    (sum, p) => ({
      open: sum.open + p.open,
      overdue: sum.overdue + p.overdue,
      assignedToMe: sum.assignedToMe + p.assignedToMe,
      completedThisWeek: sum.completedThisWeek + p.completedThisWeek,
    }),
    { ...zero },
  );

  sendSuccess(res, { summary: { ...total, byProject } });
}

/**
 * GET /tasks/search?q=: the Ctrl+K palette, across every project in the organization.
 * Matches the title, a full key (WEB-12) or a bare number (12). An exact key comes first,
 * then the most recently updated. Small on purpose: just enough to jump to a task.
 */
export async function searchTasks(req: Request, res: Response) {
  const { q, limit } = res.locals.validated.query as SearchTasksQuery;
  const organization = req.organization!._id;

  const or: Record<string, unknown>[] = [{ title: { $regex: escapeRegex(q), $options: 'i' } }];
  let exactKey: string | null = null;
  const [, projectKey, number] = q.toUpperCase().match(TASK_KEY_PATTERN) ?? [];
  if (projectKey && number) {
    exactKey = `${projectKey}-${Number(number)}`;
    const project = await ProjectModel.findOne({ organization, key: projectKey }).select('_id');
    if (project) or.push({ project: project._id, number: Number(number) });
  } else if (/^\d{1,9}$/.test(q)) {
    or.push({ number: Number(q) });
  }

  const tasks = await TaskModel.find({ organization, $or: or })
    .sort({ updatedAt: -1 })
    .limit(limit)
    .select('title status priority number project')
    .lean();
  const projects = await ProjectModel.find({ _id: { $in: [...new Set(tasks.map((t) => String(t.project)))] } })
    .select('key name status')
    .lean();
  const projectById = new Map(projects.map((p) => [String(p._id), p]));

  const results = tasks.flatMap((t) => {
    const project = projectById.get(String(t.project));
    if (!project) return [];
    return [
      {
        id: String(t._id),
        key: `${project.key}-${t.number}`,
        title: t.title,
        status: t.status,
        priority: t.priority,
        project: { id: String(project._id), key: project.key, name: project.name, status: project.status },
      },
    ];
  });
  if (exactKey) results.sort((a, b) => Number(b.key === exactKey) - Number(a.key === exactKey));
  sendSuccess(res, { tasks: results });
}
