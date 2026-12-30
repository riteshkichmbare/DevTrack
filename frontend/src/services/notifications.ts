import { api } from './api';
import type { EmailPreferences, NotificationPage } from '@/types/notification';

export function listNotifications(limit = 20): Promise<NotificationPage> {
  return api<NotificationPage>(`/notifications?limit=${limit}`);
}

export async function markNotificationRead(id: string): Promise<number> {
  const data = await api<{ unreadCount: number }>(`/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' });
  return data.unreadCount;
}

export async function markAllNotificationsRead(): Promise<void> {
  await api('/notifications/read-all', { method: 'POST' });
}

export async function getEmailPreferences(): Promise<EmailPreferences> {
  const data = await api<{ email: EmailPreferences }>('/notifications/settings');
  return data.email;
}

export async function updateEmailPreferences(email: Partial<EmailPreferences>): Promise<EmailPreferences> {
  const data = await api<{ email: EmailPreferences }>('/notifications/settings', {
    method: 'PATCH',
    body: JSON.stringify({ email }),
  });
  return data.email;
}
