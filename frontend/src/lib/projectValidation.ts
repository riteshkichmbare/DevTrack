import { z } from 'zod';

// Keep in sync with backend/src/validators/project.validators.ts

export const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9]{1,5}$/;

const name = z
  .string()
  .trim()
  .min(2, 'Project name must be at least 2 characters')
  .max(80, 'Project name must be at most 80 characters');

const description = z.string().trim().max(2000, 'Description must be at most 2000 characters');

export const createProjectSchema = z.object({
  name,
  key: z
    .string()
    .trim()
    .toUpperCase()
    .regex(PROJECT_KEY_PATTERN, '2–6 letters or digits, starting with a letter (like WEB or APP2)'),
  description,
  leadId: z.string(), // 'none' or a user id
  memberIds: z.array(z.string()),
});

export const editProjectSchema = z.object({
  name,
  description,
  leadId: z.string(), // 'none' or a user id
});

export type CreateProjectFormValues = z.infer<typeof createProjectSchema>;
export type EditProjectFormValues = z.infer<typeof editProjectSchema>;

/** Select boxes cannot hold an empty value, so "no lead" is the string 'none'. */
export const NO_LEAD = 'none';
export const toLeadId = (value: string) => (value === NO_LEAD ? null : value);
