import { api } from './api';
import type { GithubConnection, TaskGithubActivity } from '@/types/github';

const base = (orgId: string) => `/organizations/${encodeURIComponent(orgId)}/github`;

export function getGithubConnection(orgId: string): Promise<GithubConnection> {
  return api<GithubConnection>(base(orgId));
}

/** The GitHub page where the app is installed. The browser goes there and comes back to settings. */
export async function startGithubInstall(orgId: string): Promise<string> {
  const data = await api<{ url: string }>(`${base(orgId)}/install`, { method: 'POST' });
  return data.url;
}

export async function disconnectGithub(orgId: string, installationId: number): Promise<void> {
  await api(`${base(orgId)}/installations/${installationId}`, { method: 'DELETE' });
}

/** Pull requests and commits that mention the task's key. */
export function getTaskGithubActivity(orgId: string, taskId: string): Promise<TaskGithubActivity> {
  return api<TaskGithubActivity>(`/organizations/${encodeURIComponent(orgId)}/tasks/${encodeURIComponent(taskId)}/github`);
}
