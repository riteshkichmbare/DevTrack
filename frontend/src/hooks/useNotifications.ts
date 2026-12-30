import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as service from '@/services/notifications';
import type { EmailPreferences, NotificationPage } from '@/types/notification';

export const NOTIFICATIONS_QUERY_KEY = ['notifications'] as const;
export const EMAIL_PREFERENCES_QUERY_KEY = ['notifications', 'settings'] as const;

/** The newest notifications and the unread count. Refreshed every 30 seconds and when the window regains focus. */
export function useNotifications(enabled = true) {
  return useQuery({
    queryKey: NOTIFICATIONS_QUERY_KEY,
    queryFn: () => service.listNotifications(20),
    enabled,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => service.markNotificationRead(id),
    onMutate: (id) => {
      queryClient.setQueryData<NotificationPage>(NOTIFICATIONS_QUERY_KEY, (old) => {
        if (!old) return old;
        const target = old.notifications.find((n) => n.id === id);
        if (!target || target.read) return old;
        return {
          ...old,
          unreadCount: Math.max(0, old.unreadCount - 1),
          notifications: old.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
        };
      });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_QUERY_KEY, exact: true }),
  });
}

export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => service.markAllNotificationsRead(),
    onSuccess: () => {
      queryClient.setQueryData<NotificationPage>(NOTIFICATIONS_QUERY_KEY, (old) =>
        old ? { ...old, unreadCount: 0, notifications: old.notifications.map((n) => ({ ...n, read: true })) } : old,
      );
    },
  });
}

export function useEmailPreferences() {
  return useQuery({ queryKey: EMAIL_PREFERENCES_QUERY_KEY, queryFn: service.getEmailPreferences });
}

export function useUpdateEmailPreferences() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (changes: Partial<EmailPreferences>) => service.updateEmailPreferences(changes),
    // The box flips at once; if saving fails it flips back.
    onMutate: (changes) => {
      const previous = queryClient.getQueryData<EmailPreferences>(EMAIL_PREFERENCES_QUERY_KEY);
      if (previous) queryClient.setQueryData<EmailPreferences>(EMAIL_PREFERENCES_QUERY_KEY, { ...previous, ...changes });
      return { previous };
    },
    onError: (_err, _changes, context) => {
      if (context?.previous) queryClient.setQueryData(EMAIL_PREFERENCES_QUERY_KEY, context.previous);
    },
    onSuccess: (prefs) => queryClient.setQueryData(EMAIL_PREFERENCES_QUERY_KEY, prefs),
  });
}
