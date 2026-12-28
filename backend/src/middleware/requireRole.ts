import type { RequestHandler } from 'express';
import { ROLE_LABELS, ROLES, hasRoleAtLeast, type Role } from '../models/membership.model.js';
import { ApiError } from '../utils/ApiError.js';

/** "Only owners and admins can do this", "Only the owner can do this"... */
function forbiddenMessage(minimum: Role): string {
  if (minimum === 'owner') return 'Only the owner can do this';
  const allowed = ROLES.filter((role) => hasRoleAtLeast(role, minimum)).map((role) => `${ROLE_LABELS[role].toLowerCase()}s`);
  const list = allowed.length > 1 ? `${allowed.slice(0, -1).join(', ')} and ${allowed.at(-1)}` : allowed[0];
  return `Only ${list} can do this`;
}

/**
 * Allows the request only if the user's role in the organization is `minimum` or higher
 * (owner > admin > project_manager > developer). Must run after requireOrgMember.
 *
 *   router.patch('/', requireRole('admin'), ...)   // admins and owners
 */
export function requireRole(minimum: Role): RequestHandler {
  return (req, _res, next) => {
    const role = req.membership?.role;
    if (!role) return next(ApiError.notFound('Organization not found'));
    if (!hasRoleAtLeast(role, minimum)) return next(ApiError.forbidden(forbiddenMessage(minimum)));
    next();
  };
}
