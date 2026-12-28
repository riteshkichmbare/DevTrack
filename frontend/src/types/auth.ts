export type User = {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  /** The organization to open after login; null when the user has none yet (show onboarding). */
  lastOrganizationId?: string | null;
  createdAt: string;
};

export type LoginInput = { email: string; password: string };
export type RegisterInput = { name: string; email: string; password: string };
