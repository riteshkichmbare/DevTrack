import type { Request, Response } from 'express';
import { Types } from 'mongoose';
import { ProjectModel } from '../models/project.model.js';
import { TASK_PRIORITIES, TASK_STATUSES, TaskModel, type TaskPriority, type TaskStatus } from '../models/task.model.js';
import { UserModel } from '../models/user.model.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import type { InsightsQuery } from '../validators/task.validators.js';

/** How many days the "completed per day" series covers, today included. */
export const TREND_DAYS = 14;
/** How many weeks the velocity series covers, this week included. Weeks start on Monday (UTC). */
export const VELOCITY_WEEKS = 8;
/** People shown in the workload list; everyone else is left out (the list is sorted by open tasks). */
const WORKLOAD_LIMIT = 8;

const dayString = (d: Date) => d.toISOString().slice(0, 10);

/**
 * GET /organizations/:orgId/tasks/insights[?projectId=]: the numbers behind the dashboard charts.
 *
 * Without projectId: every active project of the organization. With projectId: that one project
 * (archived too, so its page can still show its history). Days are UTC, like the summary.
 */
export async function getTaskInsights(req: Request, res: Response) {
  const organizationId = req.organization!._id;
  const { projectId } = res.locals.validated.query as InsightsQuery;

  const projects = projectId
    ? await ProjectModel.find({ _id: projectId, organization: organizationId }).select('name key')
    : await ProjectModel.find({ organization: organizationId, status: 'active' })
        .collation({ locale: 'en', strength: 2 })
        .sort({ name: 1 })
        .select('name key');
  if (projectId && projects.length === 0) throw ApiError.notFound('Project not found');

  const match = { organization: organizationId, project: { $in: projects.map((p) => p._id) } };
  const isOpen = { $ne: ['$status', 'completed'] };

  const today = new Date();
  const trendStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - (TREND_DAYS - 1)));

  // Monday 00:00 UTC of this week, then back to the first week of the series.
  const daysSinceMonday = (today.getUTCDay() + 6) % 7;
  const thisWeek = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - daysSinceMonday);
  const velocityStart = new Date(thisWeek - (VELOCITY_WEEKS - 1) * 7 * 86_400_000);

  const [statusRows, priorityRows, projectRows, dayRows, workloadRows, weekRows, estimateRows] = await Promise.all([
    TaskModel.aggregate<{ _id: TaskStatus; n: number }>([{ $match: match }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    TaskModel.aggregate<{ _id: TaskPriority; n: number }>([
      { $match: { ...match, status: { $ne: 'completed' } } },
      { $group: { _id: '$priority', n: { $sum: 1 } } },
    ]),
    TaskModel.aggregate<{ _id: Types.ObjectId; total: number; completed: number }>([
      { $match: match },
      {
        $group: {
          _id: '$project',
          total: { $sum: 1 },
          completed: { $sum: { $cond: [isOpen, 0, 1] } },
        },
      },
    ]),
    TaskModel.aggregate<{ _id: string; n: number }>([
      { $match: { ...match, status: 'completed', completedAt: { $gte: trendStart } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$completedAt', timezone: 'UTC' } }, n: { $sum: 1 } } },
    ]),
    TaskModel.aggregate<{ _id: Types.ObjectId | null; open: number }>([
      { $match: { ...match, status: { $ne: 'completed' } } },
      { $group: { _id: '$assignee', open: { $sum: 1 } } },
    ]),
    // Velocity: points of estimated tasks completed each week (by their latest completedAt).
    TaskModel.aggregate<{ _id: Date; points: number; tasks: number }>([
      { $match: { ...match, status: 'completed', points: { $ne: null }, completedAt: { $gte: velocityStart } } },
      {
        $group: {
          _id: { $dateTrunc: { date: '$completedAt', unit: 'week', startOfWeek: 'monday', timezone: 'UTC' } },
          points: { $sum: '$points' },
          tasks: { $sum: 1 },
        },
      },
    ]),
    TaskModel.aggregate<{ _id: null; everEstimated: number; openPoints: number; openEstimated: number; openTotal: number }>([
      { $match: match },
      {
        $group: {
          _id: null,
          everEstimated: { $sum: { $cond: [{ $gt: ['$points', null] }, 1, 0] } },
          openPoints: { $sum: { $cond: [isOpen, { $ifNull: ['$points', 0] }, 0] } },
          openEstimated: { $sum: { $cond: [{ $and: [isOpen, { $gt: ['$points', null] }] }, 1, 0] } },
          openTotal: { $sum: { $cond: [isOpen, 1, 0] } },
        },
      },
    ]),
  ]);

  const byStatus = Object.fromEntries(TASK_STATUSES.map((s) => [s, 0])) as Record<TaskStatus, number>;
  for (const row of statusRows) byStatus[row._id] = row.n;

  const openByPriority = Object.fromEntries(TASK_PRIORITIES.map((p) => [p, 0])) as Record<TaskPriority, number>;
  for (const row of priorityRows) openByPriority[row._id] = row.n;

  const perProject = new Map(projectRows.map((r) => [String(r._id), r]));
  const projectCompletion = projects.map((p) => {
    const row = perProject.get(String(p._id));
    return { projectId: String(p._id), name: p.name, key: p.key, total: row?.total ?? 0, completed: row?.completed ?? 0 };
  });

  const perDay = new Map(dayRows.map((r) => [r._id, r.n]));
  const completedByDay = Array.from({ length: TREND_DAYS }, (_, i) => {
    const date = dayString(new Date(trendStart.getTime() + i * 86_400_000));
    return { date, count: perDay.get(date) ?? 0 };
  });

  const perWeek = new Map(weekRows.map((r) => [dayString(r._id), r]));
  const velocity = Array.from({ length: VELOCITY_WEEKS }, (_, i) => {
    const weekStart = dayString(new Date(velocityStart.getTime() + i * 7 * 86_400_000));
    const row = perWeek.get(weekStart);
    return { weekStart, points: row?.points ?? 0, tasks: row?.tasks ?? 0 };
  });
  const e = estimateRows[0];
  const estimates = {
    // Any task in scope has an estimate now (the Velocity card explains how to start otherwise).
    everEstimated: (e?.everEstimated ?? 0) > 0,
    openPoints: e?.openPoints ?? 0,
    openEstimated: e?.openEstimated ?? 0,
    openTotal: e?.openTotal ?? 0,
  };

  const unassignedOpen = workloadRows.find((r) => r._id === null)?.open ?? 0;
  const assigned = workloadRows.filter((r): r is { _id: Types.ObjectId; open: number } => r._id !== null);
  const people = await UserModel.find({ _id: { $in: assigned.map((r) => r._id) } }).select('name avatarUrl');
  const personById = new Map(people.map((u) => [String(u._id), u]));
  const workload = assigned
    .map((r) => {
      const person = personById.get(String(r._id));
      return { userId: String(r._id), name: person?.name ?? 'Former member', avatarUrl: person?.avatarUrl ?? null, open: r.open };
    })
    .sort((a, b) => b.open - a.open || a.name.localeCompare(b.name))
    .slice(0, WORKLOAD_LIMIT);

  sendSuccess(res, {
    // workloadPeople: how many people have open tasks (workload lists only the top few).
    insights: {
      byStatus,
      openByPriority,
      projectCompletion,
      completedByDay,
      workload,
      workloadPeople: assigned.length,
      unassignedOpen,
      velocity,
      estimates,
    },
  });
}
