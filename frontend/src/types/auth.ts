export type User = {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  /** The organization to open after login; null when the user has none yet (show onboarding). */
  lastOrganizationId?: string | null;
  createdAt: string;
  /** False when the account only signs in with Google (no password to confirm yet). */
  hasPassword?: boolean;
};

export type LoginInput = { email: string; password: string };
/** Sign up. organizationName is left out when the person joins through an invitation. */
export type RegisterInput = {
  firstName: string;
  lastName: string;
  organizationName?: string;
  email: string;
  password: string;
};
