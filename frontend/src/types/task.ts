import type { ProjectPerson } from './project';

// Keep in sync with docs/api.md, "Tasks (proposed, Week 4)".

export const TASK_STATUSES = ['backlog', 'todo', 'in_progress', 'in_review', 'completed', 'blocked'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

/** Story points: the estimate scale. */
export const TASK_POINTS = [1, 2, 3, 5, 8, 13] as const;
export type TaskPoints = (typeof TASK_POINTS)[number];

export type Task = {
  id: string;
  projectId: string;
  /** Project key + number, e.g. WEB-12. */
  key: string;
  number: number;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  /** Story-point estimate, or null when not estimated. */
  points: TaskPoints | null;
  /** Order inside its column: smaller is higher up. */
  position: number;
  assignee: ProjectPerson | null;
  /** A calendar day, "YYYY-MM-DD". */
  dueDate: string | null;
  labels: string[];
  createdBy: { userId: string; name: string };
  commentCount: number;
  checklist: ChecklistItem[];
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Whether the current user may delete it (the server still checks). */
  canDelete: boolean;
};

export type TaskComment = {
  id: string;
  taskId: string;
  author: ProjectPerson;
  body: string;
  createdAt: string;
};

/** One checklist item inside a task; the list's order is the array order. */
export type ChecklistItem = {
  id: string;
  text: string;
  done: boolean;
  doneBy: { userId: string; name: string } | null;
  doneAt: string | null;
};

export type TaskActivityType =
  | 'created'
  | 'status'
  | 'assignee'
  | 'priority'
  | 'due_date'
  | 'title'
  | 'labels'
  | 'description'
  | 'github_linked'
  | 'pr_merged'
  | 'checklist_done'
  | 'points';

/** One line of a task's history. `from`/`to` are display text saved at the time. */
export type TaskActivity = {
  id: string;
  type: TaskActivityType;
  from: string | null;
  to: string | null;
  /** null: GitHub. `name` is as it was at the time; userId is null once the account was deleted. */
  actor: { userId: string | null; name: string; avatarUrl: string | null } | null;
  createdAt: string;
};

export type TaskDetail = { task: Task; comments: TaskComment[]; activity: TaskActivity[]; activityTotal: number };

export type CreateTaskInput = {
  title: string;
  status?: TaskStatus;
  description?: string;
  priority?: TaskPriority;
  points?: TaskPoints | null;
  assigneeId?: string | null;
  dueDate?: string | null;
  labels?: string[];
};

export type UpdateTaskInput = Partial<Omit<CreateTaskInput, 'title'>> & {
  title?: string;
  position?: number;
};

export type TaskSummaryCounts = {
  open: number;
  overdue: number;
  assignedToMe: number;
  completedThisWeek: number;
};

export type TaskSummary = TaskSummaryCounts & {
  byProject: (TaskSummaryCounts & { projectId: string; name: string; key: string })[];
};

/** GET /tasks/insights: numbers behind the dashboard and project charts (docs/api.md). */
export type TaskInsights = {
  byStatus: Record<TaskStatus, number>;
  /** Open tasks only. */
  openByPriority: Record<TaskPriority, number>;
  projectCompletion: { projectId: string; name: string; key: string; total: number; completed: number }[];
  /** 14 UTC days, oldest first, today last. */
  completedByDay: { date: string; count: number }[];
  /** Open tasks per person, most first (top 8). */
  workload: { userId: string; name: string; avatarUrl: string | null; open: number }[];
  /** How many people have open tasks; workload lists only the top 8. */
  workloadPeople: number;
  unassignedOpen: number;
  /** Points of estimated tasks completed per week (Monday-start UTC weeks), oldest first; the last is this week. */
  velocity: { weekStart: string; points: number; tasks: number }[];
  estimates: { everEstimated: boolean; openPoints: number; openEstimated: number; openTotal: number };
};

/** One hit from GET /tasks/search (the Ctrl+K palette). */
export type TaskSearchResult = {
  id: string;
  key: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  project: { id: string; key: string; name: string; status: 'active' | 'archived' };
};
