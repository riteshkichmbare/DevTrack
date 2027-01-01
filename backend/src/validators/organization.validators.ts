import { z } from 'zod';

/** Also used by sign-up (`organizationName`). */
export const organizationName = z
  .string({ error: 'Organization name is required' })
  .trim()
  .min(2, 'Organization name must be at least 2 characters')
  .max(60, 'Organization name must be at most 60 characters');

export const createOrganizationSchema = z.object({ name: organizationName });
export const updateOrganizationSchema = z.object({ name: organizationName });

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;
