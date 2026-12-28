/**
 * In-browser fake database for the task API (development only, until Person A's tasks backend exists).
 * Saved in localStorage so tasks survive a page refresh. Organizations, members and projects are NOT
 * stored here: the handlers read them from the real backend.
 * Reset from the browser console: __devtrackMocks.reset()
 */
import type { TaskPriority, TaskStatus } from '@/types/task';

const KEY = 'devtrack:mock-tasks';

export type StoredTask = {
  id: string;
  orgId: string;
  projectId: string;
  number: number;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  position: number;
  assigneeId: string | null;
  dueDate: string | null;
  labels: string[];
  createdBy: { userId: string; name: string };
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type StoredComment = {
  id: string;
  taskId: string;
  authorId: string;
  body: string;
  createdAt: string;
};

type MockDb = { tasks: StoredTask[]; comments: StoredComment[]; counters: Record<string, number> };

const empty = (): MockDb => ({ tasks: [], comments: [], counters: {} });

function load(): MockDb {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<MockDb>) : null;
    if (parsed?.tasks && parsed.comments && parsed.counters) return parsed as MockDb;
  } catch {
    /* fall through to an empty db */
  }
  return empty();
}

function save(db: MockDb) {
  localStorage.setItem(KEY, JSON.stringify(db));
}

/** 24 hex characters, like a MongoDB id. */
export function fakeId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
}

export const mockDb = {
  tasksOfProject(projectId: string): StoredTask[] {
    return load().tasks.filter((t) => t.projectId === projectId);
  },

  tasksOfOrg(orgId: string): StoredTask[] {
    return load().tasks.filter((t) => t.orgId === orgId);
  },

  task(orgId: string, taskId: string): StoredTask | undefined {
    return load().tasks.find((t) => t.id === taskId && t.orgId === orgId);
  },

  /** Next task number for a project: counts up, never reused. */
  nextNumber(projectId: string): number {
    const db = load();
    db.counters[projectId] = (db.counters[projectId] ?? 0) + 1;
    save(db);
    return db.counters[projectId];
  },

  insertTask(task: StoredTask) {
    const db = load();
    db.tasks.push(task);
    save(db);
  },

  updateTask(taskId: string, changes: Partial<StoredTask>): StoredTask {
    const db = load();
    const task = db.tasks.find((t) => t.id === taskId)!;
    Object.assign(task, changes, { updatedAt: new Date().toISOString() });
    save(db);
    return task;
  },

  /** Renumbers one column 1000, 2000, ... when positions get too close. */
  renumberColumn(projectId: string, status: TaskStatus) {
    const db = load();
    db.tasks
      .filter((t) => t.projectId === projectId && t.status === status)
      .sort((a, b) => a.position - b.position)
      .forEach((t, i) => (t.position = (i + 1) * 1000));
    save(db);
  },

  deleteTask(taskId: string) {
    const db = load();
    db.tasks = db.tasks.filter((t) => t.id !== taskId);
    db.comments = db.comments.filter((c) => c.taskId !== taskId);
    save(db);
  },

  comments(taskId: string): StoredComment[] {
    return load().comments.filter((c) => c.taskId === taskId);
  },

  insertComment(comment: StoredComment) {
    const db = load();
    db.comments.push(comment);
    save(db);
  },

  reset() {
    localStorage.removeItem(KEY);
  },
};
