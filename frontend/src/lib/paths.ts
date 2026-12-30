/**
 * Readable app URLs: /app/<org slug>/projects/<KEY>/board?task=<KEY-12>.
 * Old id links (/app/o/<orgId>/...) still work: see components/LegacyOrgRedirect.tsx.
 */
export const OBJECT_ID = /^[a-f0-9]{24}$/i;

/** /app/acme-labs, or /app/acme-labs/<sub> */
export function orgPath(orgSlug: string, sub = ''): string {
  return `/app/${orgSlug}${sub ? `/${sub.replace(/^\//, '')}` : ''}`;
}

export function projectPath(orgSlug: string, projectKey: string): string {
  return orgPath(orgSlug, `projects/${projectKey}`);
}

export function boardPath(orgSlug: string, projectKey: string, search?: URLSearchParams | string): string {
  const query = search ? String(search) : '';
  return `${projectPath(orgSlug, projectKey)}/board${query ? `?${query}` : ''}`;
}

/** The board with one task open. */
export function taskPath(orgSlug: string, projectKey: string, taskKey: string): string {
  return boardPath(orgSlug, projectKey, new URLSearchParams({ task: taskKey }));
}
