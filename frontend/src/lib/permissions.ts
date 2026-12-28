import type { OrgRole } from '@/types/organization';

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
