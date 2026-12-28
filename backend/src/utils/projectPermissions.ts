import type { Types } from 'mongoose';
import { hasRoleAtLeast, type Role } from '../models/membership.model.js';

/**
 * Project permission rules, in one place. Keep in sync with frontend/src/lib/permissions.ts
 * (the frontend only uses them to show or hide buttons; these are the real checks).
 *
 *   view      every organization member
 *   create    owner, admin, project_manager
 *   manage    owner, admin, or a project_manager who is the project's lead
 *             (edit, archive, restore, add/remove members)
 *   delete    owner, admin (and only archived projects)
 */
export function canCreateProject(role: Role): boolean {
  return hasRoleAtLeast(role, 'project_manager');
}

export function canManageProject(
  role: Role,
  userId: Types.ObjectId | string,
  project: { lead?: Types.ObjectId | null },
): boolean {
  if (hasRoleAtLeast(role, 'admin')) return true;
  return role === 'project_manager' && project.lead != null && String(project.lead) === String(userId);
}

export function canDeleteProject(role: Role): boolean {
  return hasRoleAtLeast(role, 'admin');
}
