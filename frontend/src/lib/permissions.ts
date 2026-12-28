import { ORG_ROLES, type OrgRole } from '@/types/organization';

/**
 * UI-only helpers for showing or hiding actions.
 * The backend enforces every rule; never rely on these for security.
 */
export const ROLE_LABELS: Record<OrgRole, string> = {
  owner: 'Owner',
  admin: 'Admin',
  project_manager: 'Project Manager',
  developer: 'Developer',
};

export function canManageOrg(role: OrgRole | undefined): boolean {
  return role === 'owner' || role === 'admin';
}

/** Owners, admins and project managers can create projects (backend: utils/projectPermissions.ts). */
export function canCreateProject(role: OrgRole | undefined): boolean {
  return role === 'owner' || role === 'admin' || role === 'project_manager';
}

/** Only owners and admins can delete a project, and only once it is archived. */
export function canDeleteProject(role: OrgRole | undefined): boolean {
  return role === 'owner' || role === 'admin';
}

// Editing a specific project also allows its lead: use `project.canManage` from the API for that.

const ROLE_RANK: Record<OrgRole, number> = { developer: 1, project_manager: 2, admin: 3, owner: 4 };

/** Owners and admins invite people, change roles and remove members. */
export const canManageMembers = canManageOrg;

/** Roles someone with `actorRole` may give: up to their own (only owners make owners). */
export function assignableRoles(actorRole: OrgRole): OrgRole[] {
  return ORG_ROLES.filter((role) => ROLE_RANK[role] <= ROLE_RANK[actorRole]);
}

/** Whether `actorRole` may change or remove a member with `targetRole`. Admins cannot touch owners. */
export function canEditMember(actorRole: OrgRole, targetRole: OrgRole): boolean {
  if (!canManageMembers(actorRole)) return false;
  return actorRole === 'owner' || targetRole !== 'owner';
}
