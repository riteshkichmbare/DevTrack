import { api } from './api';
import type { CreateProjectInput, Project, ProjectListFilter, UpdateProjectInput } from '@/types/project';

const base = (orgId: string) => `/organizations/${encodeURIComponent(orgId)}/projects`;
const one = (orgId: string, projectId: string) => `${base(orgId)}/${encodeURIComponent(projectId)}`;

type ProjectResponse = { project: Project };

export async function listProjects(orgId: string, filter: ProjectListFilter): Promise<Project[]> {
  const params = new URLSearchParams({ status: filter.status });
  if (filter.mine) params.set('mine', 'true');
  const data = await api<{ projects: Project[] }>(`${base(orgId)}?${params}`);
  return data.projects;
}

export async function getProject(orgId: string, projectId: string): Promise<Project> {
  return (await api<ProjectResponse>(one(orgId, projectId))).project;
}

export async function suggestProjectKey(orgId: string, name: string): Promise<string> {
  const data = await api<{ key: string }>(`${base(orgId)}/key-suggestion?${new URLSearchParams({ name })}`);
  return data.key;
}

export async function createProject(orgId: string, input: CreateProjectInput): Promise<Project> {
  const data = await api<ProjectResponse>(base(orgId), { method: 'POST', body: JSON.stringify(input) });
  return data.project;
}

export async function updateProject(orgId: string, projectId: string, input: UpdateProjectInput): Promise<Project> {
  const data = await api<ProjectResponse>(one(orgId, projectId), { method: 'PATCH', body: JSON.stringify(input) });
  return data.project;
}

export async function archiveProject(orgId: string, projectId: string): Promise<Project> {
  return (await api<ProjectResponse>(`${one(orgId, projectId)}/archive`, { method: 'POST' })).project;
}

export async function restoreProject(orgId: string, projectId: string): Promise<Project> {
  return (await api<ProjectResponse>(`${one(orgId, projectId)}/restore`, { method: 'POST' })).project;
}

export async function deleteProject(orgId: string, projectId: string): Promise<void> {
  await api<null>(one(orgId, projectId), { method: 'DELETE' });
}

export async function addProjectMember(orgId: string, projectId: string, userId: string): Promise<Project> {
  const data = await api<ProjectResponse>(`${one(orgId, projectId)}/members`, {
    method: 'POST',
    body: JSON.stringify({ userId }),
  });
  return data.project;
}

export async function removeProjectMember(orgId: string, projectId: string, userId: string): Promise<Project> {
  const data = await api<ProjectResponse>(`${one(orgId, projectId)}/members/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
  return data.project;
}
