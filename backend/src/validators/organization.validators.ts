import { z } from 'zod';

const name = z
  .string({ error: 'Organization name is required' })
  .trim()
  .min(2, 'Organization name must be at least 2 characters')
  .max(60, 'Organization name must be at most 60 characters');

export const createOrganizationSchema = z.object({ name });
export const updateOrganizationSchema = z.object({ name });

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;
