import { api } from './api';

export interface AnnouncementInput {
  subject: string;
  body: string;
}

export interface SentAnnouncement {
  id: string;
  subject: string;
  recipientCount: number;
}

/** To everyone in the organization, or with projectId, to that project's team. */
export async function sendAnnouncement(orgId: string, input: AnnouncementInput, projectId?: string): Promise<SentAnnouncement> {
  const base = `/organizations/${encodeURIComponent(orgId)}`;
  const path = projectId ? `${base}/projects/${encodeURIComponent(projectId)}/announcements` : `${base}/announcements`;
  const data = await api<{ announcement: SentAnnouncement }>(path, { method: 'POST', body: JSON.stringify(input) });
  return data.announcement;
}
