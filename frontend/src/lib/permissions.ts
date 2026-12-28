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
