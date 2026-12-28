import { z } from 'zod';
import { PROJECT_KEY_PATTERN } from '../utils/projectKey.js';

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');

const name = z
  .string({ error: 'Project name is required' })
  .trim()
  .min(2, 'Project name must be at least 2 characters')
  .max(80, 'Project name must be at most 80 characters');

const description = z.string().trim().max(2000, 'Description must be at most 2000 characters');

const key = z
  .string()
  .trim()
  .toUpperCase()
  .regex(PROJECT_KEY_PATTERN, 'Key must be 2–6 letters or digits and start with a letter, like WEB or APP2');

export const createProjectSchema = z.object({
  name,
  key: key.optional(), // left out: the server picks a free one from the name
  description: description.optional(),
  leadId: objectId.nullish(),
  memberIds: z.array(objectId).max(200, 'Too many members').optional(),
});

export const updateProjectSchema = z
  .object({
    name: name.optional(),
    description: description.optional(),
    leadId: objectId.nullable().optional(), // null removes the lead
    key: z.unknown().optional(),
  })
  .refine((data) => data.key === undefined, {
    message: 'The project key cannot be changed: existing task keys depend on it',
    path: ['key'],
  })
  .refine((data) => data.name !== undefined || data.description !== undefined || data.leadId !== undefined, {
    message: 'Nothing to update',
  });

export const addProjectMemberSchema = z.object({ userId: objectId });
export const projectMemberParamsSchema = z.object({ userId: objectId });

export const listProjectsQuerySchema = z.object({
  status: z.enum(['active', 'archived']).default('active'),
  mine: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const keySuggestionQuerySchema = z.object({ name });

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
export type AddProjectMemberInput = z.infer<typeof addProjectMemberSchema>;
export type ListProjectsQuery = z.infer<typeof listProjectsQuerySchema>;
export type KeySuggestionQuery = z.infer<typeof keySuggestionQuerySchema>;
