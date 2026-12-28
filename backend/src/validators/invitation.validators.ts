import { z } from 'zod';
import { ROLES } from '../models/membership.model.js';
import { INVITABLE_ROLES } from '../models/invitation.model.js';

export const createInvitationSchema = z.object({
  email: z
    .string({ error: 'Email is required' })
    .trim()
    .toLowerCase()
    .max(254, 'Email must be at most 254 characters')
    .pipe(z.email('Enter a valid email address')),
  role: z.enum(INVITABLE_ROLES, { error: 'Role must be admin, project_manager or developer' }),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(ROLES, { error: 'Role must be owner, admin, project_manager or developer' }),
});

export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;
export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;
