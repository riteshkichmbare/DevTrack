import type { Task, TaskInsights, TaskPriority, TaskStatus } from '@/types/task';

export const STATUS_LABELS: Record<TaskStatus, string> = {
  backlog: 'Backlog',
  todo: 'To Do',
  in_progress: 'In Progress',
  in_review: 'In Review',
  completed: 'Completed',
  blocked: 'Blocked',
};

/** Small coloured dot shown next to each column title (same colours as the charts). */
export const STATUS_DOT: Record<TaskStatus, string> = {
  backlog: 'bg-(--status-backlog)',
  todo: 'bg-(--status-todo)',
  in_progress: 'bg-(--status-in_progress)',
  in_review: 'bg-(--status-in_review)',
  completed: 'bg-(--status-completed)',
  blocked: 'bg-(--status-blocked)',
};

/** CSS colour of each status, for charts (light and dark values live in index.css). */
export const STATUS_COLOR: Record<TaskStatus, string> = {
  backlog: 'var(--status-backlog)',
  todo: 'var(--status-todo)',
  in_progress: 'var(--status-in_progress)',
  in_review: 'var(--status-in_review)',
  completed: 'var(--status-completed)',
  blocked: 'var(--status-blocked)',
};

export const PRIORITY_COLOR: Record<TaskPriority, string> = {
  low: 'var(--priority-low)',
  medium: 'var(--priority-medium)',
  high: 'var(--priority-high)',
  urgent: 'var(--priority-urgent)',
};

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
};

/**
 * Average points per finished week, counted from the first week anything was completed with points.
 * The last entry is this (unfinished) week and is left out. Null until there is a finished week to
 * average, so a team that just started estimating doesn't see a misleadingly low number.
 */
/** Open tasks per person for a bar list, with unassigned work last and muted. */
export function workloadItems(data: Pick<TaskInsights, 'workload' | 'unassignedOpen'>) {
  return [
    ...data.workload.map((w) => ({ id: w.userId, label: w.name, value: w.open })),
    ...(data.unassignedOpen > 0 ? [{ id: 'unassigned', label: 'Unassigned', value: data.unassignedOpen, muted: true }] : []),
  ];
}

export function averageVelocity(weeks: { points: number }[]): number | null {
  const finished = weeks.slice(0, -1);
  const first = finished.findIndex((w) => w.points > 0);
  if (first === -1) return null;
  const counted = finished.slice(first);
  return Math.round(counted.reduce((n, w) => n + w.points, 0) / counted.length);
}

/** "1 point", "5 points". */
export function pointsLabel(points: number): string {
  return `${points} ${points === 1 ? 'point' : 'points'}`;
}

/** Soft pill colours: calm for low, warmer as it gets more pressing. */
/** Today as "YYYY-MM-DD" in the user's own time zone (due dates are calendar days). */
export function todayString(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isOverdue(task: Pick<Task, 'dueDate' | 'status'>, today = todayString()): boolean {
  return Boolean(task.dueDate) && task.status !== 'completed' && task.dueDate! < today;
}

/** Monday 00:00 UTC of the current week (matches the summary endpoint). */
export function startOfWeekUtc(now = new Date()): Date {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const daysSinceMonday = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - daysSinceMonday);
  return d;
}

export function completedThisWeek(task: Pick<Task, 'status' | 'completedAt'>, now = new Date()): boolean {
  return task.status === 'completed' && Boolean(task.completedAt) && new Date(task.completedAt!) >= startOfWeekUtc(now);
}

const dueFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

/** "5 Jan" for a "YYYY-MM-DD" day, without time-zone shifts. */
export function formatDueDate(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return dueFormat.format(new Date(y!, m! - 1, d!));
}

// --- Order inside a column (docs/api.md: "position") -------------------------------------------

export const POSITION_STEP = 1000;

/**
 * A position between two neighbours, so only the moved task changes.
 * `before` is the task above the drop spot, `after` the one below (either may be missing).
 */
export function positionBetween(before: number | undefined, after: number | undefined): number {
  if (before === undefined && after === undefined) return POSITION_STEP;
  if (before === undefined) return after! / 2;
  if (after === undefined) return before + POSITION_STEP;
  return (before + after) / 2;
}

export function byPosition(a: Pick<Task, 'position'>, b: Pick<Task, 'position'>): number {
  return a.position - b.position;
}

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

/** "5 minutes ago", "yesterday"... */
export function timeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return 'just now';
}
