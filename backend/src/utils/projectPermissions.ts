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

/*
 * Task rules (Week 4):
 *
 *   view tasks, labels, comments      every organization member
 *   create, edit, move, assign tasks  project members, plus anyone who can manage the project
 *   comment                           the same people
 *   delete a task                     its creator, or a manager
 *   manage labels                     managers
 *   edit a comment                    its author only
 *   delete a comment                  its author, or a manager
 */
type ProjectPeople = { lead?: Types.ObjectId | null; members: { user: Types.ObjectId | string }[] };

export function isProjectMember(userId: Types.ObjectId | string, project: ProjectPeople): boolean {
  return project.members.some((m) => String(m.user) === String(userId));
}

export function canEditTasks(role: Role, userId: Types.ObjectId | string, project: ProjectPeople): boolean {
  return canManageProject(role, userId, project) || isProjectMember(userId, project);
}

export function canDeleteTask(
  role: Role,
  userId: Types.ObjectId | string,
  project: ProjectPeople,
  task: { createdBy: Types.ObjectId | string },
): boolean {
  return canManageProject(role, userId, project) || String(task.createdBy) === String(userId);
}
