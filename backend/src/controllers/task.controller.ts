import type { Request, Response } from 'express';
import type { Types } from 'mongoose';
import { CommentModel } from '../models/comment.model.js';
import { LabelModel } from '../models/label.model.js';
import { ProjectModel, type ProjectDocument } from '../models/project.model.js';
import { TaskModel, type TaskDocument, type TaskStatus } from '../models/task.model.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { canDeleteTask, isProjectMember } from '../utils/projectPermissions.js';
import { PUBLIC_USER_FIELDS, toPersonOrNull } from '../utils/publicUser.js';
import { POSITION_GAP, positionAtEnd, positionBetween } from '../utils/taskPosition.js';
import { runInTransaction } from '../utils/transaction.js';
import {
  TASK_KEY_PATTERN,
  type CreateTaskInput,
  type ListTasksQuery,
  type MoveTaskInput,
  type UpdateTaskInput,
} from '../validators/task.validators.js';

// --- Helpers -------------------------------------------------------------------------------

const TASK_POPULATE = [
  { path: 'assignee', select: PUBLIC_USER_FIELDS },
  { path: 'createdBy', select: PUBLIC_USER_FIELDS },
  { path: 'labels', select: 'name color' },
];

type PopulatedLabel = { _id: Types.ObjectId; name: string; color: string };

/** The id of a reference, whether it is populated or not. */
function idOf(value: unknown): string {
  if (value && typeof value === 'object' && '_id' in value) return String((value as { _id: unknown })._id);
  return String(value);
}

function toDay(date: Date | null | undefined): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

/** The task as the client sees it. Call after populating TASK_POPULATE. */
export function taskToResponse(task: TaskDocument, project: ProjectDocument, req: Request) {
  const labels = (task.labels as unknown as (PopulatedLabel | null)[])
    .filter((l): l is PopulatedLabel => Boolean(l && typeof l === 'object' && 'name' in l))
    .map((l) => ({ id: String(l._id), name: l.name, color: l.color }));

  return {
    id: String(task._id),
    key: `${project.key}-${task.number}`,
    number: task.number,
    projectId: String(task.project),
    organizationId: String(task.organization),
    title: task.title,
    description: task.description ?? '',
    status: task.status,
    priority: task.priority,
    assignee: toPersonOrNull(task.assignee),
    labels,
    dueDate: toDay(task.dueDate),
    position: task.position,
    completedAt: task.completedAt ?? null,
    statusChangedAt: task.statusChangedAt ?? null,
    commentCount: task.commentCount,
    createdBy: toPersonOrNull(task.createdBy),
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    canDelete: canDeleteTask(req.membership!.role, req.user!._id, project, { createdBy: idOf(task.createdBy) }),
  };
}

async function respondWithTask(res: Response, req: Request, task: TaskDocument, status = 200) {
  await task.populate(TASK_POPULATE);
  sendSuccess(res, { task: taskToResponse(task, req.project!, req) }, status);
}

function assertAssignable(project: ProjectDocument, userId: string) {
  if (!isProjectMember(userId, project)) {
    throw ApiError.badRequest('The assignee must be a member of this project');
  }
}

/** Every label must belong to this project. Returns the ids without duplicates. */
async function assertProjectLabels(project: ProjectDocument, labelIds: string[]): Promise<string[]> {
  const unique = [...new Set(labelIds)];
  if (unique.length === 0) return unique;
  const count = await LabelModel.countDocuments({ _id: { $in: unique }, project: project._id });
  if (count !== unique.length) throw ApiError.badRequest('Labels must belong to this project');
  return unique;
}

/** Highest position in a column (or null if it is empty), ignoring `exceptId`. */
async function lastPosition(projectId: Types.ObjectId, status: TaskStatus, exceptId?: Types.ObjectId) {
  const last = await TaskModel.findOne({ project: projectId, status, ...(exceptId && { _id: { $ne: exceptId } }) })
    .sort({ position: -1 })
    .select('position');
  return last?.position ?? null;
}

/** Status change: records when it happened, and when the task was finished (Month 3 rules use both). */
function applyStatus(task: TaskDocument, status: TaskStatus) {
  if (task.status === status) return;
  task.status = status;
  task.statusChangedAt = new Date();
  task.completedAt = status === 'done' ? new Date() : null;
}

/** Renumbers a column 1000, 2000, 3000... in its current order (when midpoints run out of room). */
async function renumberColumn(projectId: Types.ObjectId, status: TaskStatus, exceptId: Types.ObjectId) {
  const tasks = await TaskModel.find({ project: projectId, status, _id: { $ne: exceptId } })
    .sort({ position: 1, number: 1 })
    .select('_id');
  if (tasks.length === 0) return;
  await TaskModel.bulkWrite(
    tasks.map((t, i) => ({
      updateOne: { filter: { _id: t._id }, update: { $set: { position: (i + 1) * POSITION_GAP } } },
    })),
  );
}

/**
 * Where to drop `task` in column `status`: between the task `beforeId` (above) and `afterId` (below).
 * Only one is needed; the other neighbour is looked up. Returns null when there is no room left.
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

// --- Handlers ------------------------------------------------------------------------------

/** GET /projects/:projectId/tasks: the whole board, in column order. */
export async function listTasks(req: Request, res: Response) {
  const query = res.locals.validated.query as ListTasksQuery;
  const project = req.project!;

  const filter: Record<string, unknown> = { organization: req.organization!._id, project: project._id };
  if (query.status) filter.status = query.status;
  if (query.priority) filter.priority = query.priority;
  if (query.assignee === 'me') filter.assignee = req.user!._id;
  else if (query.assignee === 'none') filter.assignee = null;
  else if (query.assignee) filter.assignee = query.assignee;
  if (query.label) filter.labels = query.label;
  if (query.q) {
    // "login", "42" or "DT-42"
    const or: Record<string, unknown>[] = [{ title: { $regex: escapeRegex(query.q), $options: 'i' } }];
    const number = query.q.match(/^(?:[A-Za-z][A-Za-z0-9]*-)?(\d{1,9})$/);
    if (number) or.push({ number: Number(number[1]) });
    filter.$or = or;
  }

  const tasks = await TaskModel.find(filter).sort({ position: 1, number: 1 }).limit(1000).populate(TASK_POPULATE);
  sendSuccess(res, { tasks: tasks.map((t) => taskToResponse(t, project, req)) });
}

/** POST /projects/:projectId/tasks: gets the next number (DT-43) and goes to the bottom of its column. */
export async function createTask(req: Request, res: Response) {
  const input = res.locals.validated.body as CreateTaskInput;
  const project = req.project!;

  if (input.assigneeId) assertAssignable(project, input.assigneeId);
  const labels = await assertProjectLabels(project, input.labelIds ?? []);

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
    priority: input.priority ?? 'none',
    assignee: input.assigneeId ?? null,
    labels,
    dueDate: input.dueDate ?? null,
    position: positionAtEnd(await lastPosition(project._id, status)),
    completedAt: status === 'done' ? new Date() : null,
    createdBy: req.user!._id,
  });

  await respondWithTask(res, req, task, 201);
}

/** GET /projects/:projectId/tasks/:taskNumber */
export async function getTask(req: Request, res: Response) {
  await respondWithTask(res, req, req.task!);
}

/** PATCH /projects/:projectId/tasks/:taskNumber */
export async function updateTask(req: Request, res: Response) {
  const input = res.locals.validated.body as UpdateTaskInput;
  const project = req.project!;
  const task = req.task!;

  if (input.title !== undefined) task.title = input.title;
  if (input.description !== undefined) task.description = input.description;
  if (input.priority !== undefined) task.priority = input.priority;
  if (input.dueDate !== undefined) task.dueDate = input.dueDate;

  if (input.assigneeId !== undefined) {
    if (input.assigneeId !== null) assertAssignable(project, input.assigneeId);
    task.set('assignee', input.assigneeId);
  }
  if (input.labelIds !== undefined) {
    task.set('labels', await assertProjectLabels(project, input.labelIds));
  }
  if (input.status !== undefined && input.status !== task.status) {
    task.position = positionAtEnd(await lastPosition(project._id, input.status, task._id));
    applyStatus(task, input.status);
  }

  await task.save();
  await respondWithTask(res, req, task);
}

/** POST /projects/:projectId/tasks/:taskNumber/move: Kanban drag and drop. */
export async function moveTask(req: Request, res: Response) {
  const input = res.locals.validated.body as MoveTaskInput;
  const task = req.task!;

  let position = await dropPosition(task, input);
  if (position === null) {
    await renumberColumn(task.project, input.status, task._id);
    position = await dropPosition(task, input);
    // Still no room after renumbering: beforeId is not above afterId.
    if (position === null) throw ApiError.badRequest('beforeId must be the task just above afterId');
  }

  task.position = position;
  applyStatus(task, input.status);
  await task.save();
  await respondWithTask(res, req, task);
}

/** DELETE /projects/:projectId/tasks/:taskNumber (its creator or a manager). Its number is not reused. */
export async function deleteTask(req: Request, res: Response) {
  const task = req.task!;
  if (!canDeleteTask(req.membership!.role, req.user!._id, req.project!, task)) {
    throw ApiError.forbidden("Only the task's creator, owners, admins and the project lead can delete it");
  }

  await runInTransaction(async (session) => {
    await CommentModel.deleteMany({ task: task._id }, { session });
    await TaskModel.deleteOne({ _id: task._id, project: task.project }, { session });
  });
  sendSuccess(res, null);
}

/**
 * GET /organizations/:orgId/tasks/by-key/:taskKey: finds "DT-42" in this organization.
 * For links in the app now, and for GitHub commit messages in Month 2.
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
