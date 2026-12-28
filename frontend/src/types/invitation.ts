import type { OrgRole } from './organization';

/** Roles that can be given through an invitation (owners are made by changing a member's role). */
export const INVITABLE_ROLES = ['admin', 'project_manager', 'developer'] as const satisfies readonly OrgRole[];
export type InvitableRole = (typeof INVITABLE_ROLES)[number];

/** A pending invitation, as owners and admins see it on the Members page. */
export type Invitation = {
  id: string;
  email: string;
  role: InvitableRole;
  status: 'pending' | 'accepted' | 'declined' | 'revoked';
  invitedBy: { id: string; name: string } | null;
  expiresAt: string;
  createdAt: string;
};

/** What anyone with the link sees on /invite/:token. */
export type InvitationPreview = {
  email: string;
  role: InvitableRole;
  expiresAt: string;
  organization: { id: string; name: string };
  invitedBy: { name: string } | null;
};

export type CreateInvitationInput = { email: string; role: InvitableRole };
