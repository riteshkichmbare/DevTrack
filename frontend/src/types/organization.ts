export const ORG_ROLES = ['owner', 'admin', 'project_manager', 'developer'] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

export type Organization = {
  id: string;
  name: string;
  slug: string;
  /** The current user's role in this organization. */
  role: OrgRole;
  createdAt: string;
  updatedAt: string;
};

export type Member = {
  userId: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  role: OrgRole;
  joinedAt: string;
};

export type CreateOrganizationInput = { name: string };
export type UpdateOrganizationInput = { name: string };
