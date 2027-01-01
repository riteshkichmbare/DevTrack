import { api } from './api';
import type {
  CreateTaskInput,
  Task,
  TaskComment,
  TaskInsights,
  TaskSearchResult,
  TaskSummary,
  TaskDetail,
  UpdateTaskInput,
} from '@/types/task';

const org = (orgId: string) => `/organizations/${encodeURIComponent(orgId)}`;
const taskPath = (orgId: string, taskId: string) => `${org(orgId)}/tasks/${encodeURIComponent(taskId)}`;

export async function listProjectTasks(orgId: string, projectId: string): Promise<Task[]> {
  const data = await api<{ tasks: Task[] }>(`${org(orgId)}/projects/${encodeURIComponent(projectId)}/tasks`);
  return data.tasks;
}

export async function createTask(orgId: string, projectId: string, input: CreateTaskInput): Promise<Task> {
  const data = await api<{ task: Task }>(`${org(orgId)}/projects/${encodeURIComponent(projectId)}/tasks`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.task;
}

export async function getTask(orgId: string, taskId: string): Promise<TaskDetail> {
  return api<TaskDetail>(taskPath(orgId, taskId));
}

export async function updateTask(orgId: string, taskId: string, input: UpdateTaskInput): Promise<Task> {
  const data = await api<{ task: Task }>(taskPath(orgId, taskId), { method: 'PATCH', body: JSON.stringify(input) });
  return data.task;
}

/** keepalive lets the request finish while the page is closing (a pending undoable delete). */
export async function deleteTask(orgId: string, taskId: string, keepalive = false): Promise<void> {
  await api(taskPath(orgId, taskId), { method: 'DELETE', keepalive });
}

const checklistPath = (orgId: string, taskId: string) => `${taskPath(orgId, taskId)}/checklist`;

export async function addChecklistItem(orgId: string, taskId: string, text: string): Promise<Task> {
  const data = await api<{ task: Task }>(checklistPath(orgId, taskId), { method: 'POST', body: JSON.stringify({ text }) });
  return data.task;
}

export async function updateChecklistItem(
  orgId: string,
  taskId: string,
  itemId: string,
  changes: { text?: string; done?: boolean },
): Promise<Task> {
  const data = await api<{ task: Task }>(`${checklistPath(orgId, taskId)}/${encodeURIComponent(itemId)}`, {
    method: 'PATCH',
    body: JSON.stringify(changes),
  });
  return data.task;
}

export async function deleteChecklistItem(orgId: string, taskId: string, itemId: string): Promise<Task> {
  const data = await api<{ task: Task }>(`${checklistPath(orgId, taskId)}/${encodeURIComponent(itemId)}`, { method: 'DELETE' });
  return data.task;
}

export async function reorderChecklist(orgId: string, taskId: string, itemIds: string[]): Promise<Task> {
  const data = await api<{ task: Task }>(`${checklistPath(orgId, taskId)}/order`, { method: 'PUT', body: JSON.stringify({ itemIds }) });
  return data.task;
}

export async function addComment(orgId: string, taskId: string, body: string): Promise<TaskComment> {
  const data = await api<{ comment: TaskComment }>(`${taskPath(orgId, taskId)}/comments`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  });
  return data.comment;
}

export async function getTaskSummary(orgId: string): Promise<TaskSummary> {
  const data = await api<{ summary: TaskSummary }>(`${org(orgId)}/tasks/summary`);
  return data.summary;
}

export async function getTaskInsights(orgId: string, projectId?: string): Promise<TaskInsights> {
  const query = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
  const data = await api<{ insights: TaskInsights }>(`${org(orgId)}/tasks/insights${query}`);
  return data.insights;
}

/** Ctrl+K: tasks across the organization by title, key (WEB-12) or number. */
export async function searchTasks(orgId: string, q: string, signal?: AbortSignal): Promise<TaskSearchResult[]> {
  const params = new URLSearchParams({ q });
  const data = await api<{ tasks: TaskSearchResult[] }>(`${org(orgId)}/tasks/search?${params}`, { signal });
  return data.tasks;
}
