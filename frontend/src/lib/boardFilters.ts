import { boardPath } from './paths';
import { completedThisWeek, isOverdue } from './tasks';
import { TASK_PRIORITIES, type Task, type TaskPriority } from '@/types/task';

/** Quick views the dashboard cards link to. */
export const BOARD_VIEWS = ['open', 'overdue', 'done-week'] as const;
export type BoardView = (typeof BOARD_VIEWS)[number];

export const VIEW_LABELS: Record<BoardView, string> = {
  open: 'Open tasks',
  overdue: 'Overdue',
  'done-week': 'Completed this week',
};

/**
 * Board filters, kept in the URL (?q=&assignee=&priority=&label=&view=) so a filtered board
 * can be linked to (the dashboard cards do) and survives a refresh.
 */
export type BoardFilters = {
  q: string;
  /** A user id, "me" or "none" (unassigned). */
  assignee: string | null;
  priority: TaskPriority | null;
  label: string | null;
  view: BoardView | null;
};

const FILTER_KEYS = ['q', 'assignee', 'priority', 'label', 'view'] as const;

export function readFilters(params: URLSearchParams): BoardFilters {
  const priority = params.get('priority');
  const view = params.get('view');
  return {
    q: params.get('q') ?? '',
    assignee: params.get('assignee') || null,
    priority: TASK_PRIORITIES.includes(priority as TaskPriority) ? (priority as TaskPriority) : null,
    label: params.get('label') || null,
    view: BOARD_VIEWS.includes(view as BoardView) ? (view as BoardView) : null,
  };
}

/** A copy of `params` with one filter changed (other parameters, like ?task=, are kept). */
export function withFilter(params: URLSearchParams, key: (typeof FILTER_KEYS)[number], value: string | null) {
  const next = new URLSearchParams(params);
  if (value) next.set(key, value);
  else next.delete(key);
  return next;
}

export function withoutFilters(params: URLSearchParams) {
  const next = new URLSearchParams(params);
  for (const key of FILTER_KEYS) next.delete(key);
  return next;
}

export function hasFilters(f: BoardFilters): boolean {
  return Boolean(f.q || f.assignee || f.priority || f.label || f.view);
}

export function matchesFilters(task: Task, f: BoardFilters, myUserId: string | undefined): boolean {
  if (f.q && !`${task.key} ${task.title}`.toLowerCase().includes(f.q.trim().toLowerCase())) return false;
  if (f.assignee === 'none' && task.assignee) return false;
  if (f.assignee === 'me' && task.assignee?.userId !== myUserId) return false;
  if (f.assignee && f.assignee !== 'none' && f.assignee !== 'me' && task.assignee?.userId !== f.assignee) return false;
  if (f.priority && task.priority !== f.priority) return false;
  if (f.label && !task.labels.some((l) => l.toLowerCase() === f.label!.toLowerCase())) return false;
  if (f.view === 'open' && task.status === 'completed') return false;
  if (f.view === 'overdue' && !isOverdue(task)) return false;
  if (f.view === 'done-week' && !completedThisWeek(task)) return false;
  return true;
}

/** Link to a project's board with a dashboard view (and optionally "assigned to me"). */
export function boardLink(orgSlug: string, projectKey: string, view: BoardView, mine = false): string {
  const params = new URLSearchParams({ view });
  if (mine) params.set('assignee', 'me');
  return boardPath(orgSlug, projectKey, params);
}
