import type { RequestHandler } from 'express';
import { hasRoleAtLeast, type Role } from '../models/membership.model.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Allows the request only if the user's role in the organization is `minimum` or higher
 * (owner > admin > member). Must run after requireOrgMember.
 *
 *   router.patch('/', requireRole('admin'), ...)   // admins and owners
 */
export function requireRole(minimum: Role): RequestHandler {
  return (req, _res, next) => {
    const role = req.membership?.role;
    if (!role) return next(ApiError.notFound('Organization not found'));
    if (!hasRoleAtLeast(role, minimum)) {
      return next(ApiError.forbidden(`Only ${minimum === 'owner' ? 'the owner' : `${minimum}s and above`} can do this`));
    }
    next();
  };
}
