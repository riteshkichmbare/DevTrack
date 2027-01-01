export type NotificationType =
  | 'task_assigned'
  | 'task_commented'
  | 'task_status_changed'
  | 'pr_merged'
  | 'pr_changes_requested'
  | 'invited_to_org'
  | 'added_to_project'
  | 'announcement'
  | 'mentioned';

export interface AppNotification {
  id: string;
  type: NotificationType;
  /** Ready to show: "Priya assigned you WEB-12: Fix the navbar" */
  message: string;
  /** Start of a comment, for task_commented and mentioned. */
  excerpt: string | null;
  /** App path to open, or null (invitations: the link is in the email). */
  link: string | null;
  organizationId: string;
  organizationName: string | null;
  read: boolean;
  createdAt: string;
}

export interface NotificationPage {
  notifications: AppNotification[];
  unreadCount: number;
  nextCursor: string | null;
}

export type EmailPreferences = {
  assigned: boolean;
  comments: boolean;
  statusChanges: boolean;
  pullRequests: boolean;
  projectAdded: boolean;
  announcements: boolean;
};
