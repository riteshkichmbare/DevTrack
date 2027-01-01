import { z } from 'zod';
import { TASK_POINTS, TASK_PRIORITIES, TASK_STATUSES } from '../models/task.model.js';

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');

const title = z
  .string({ error: 'Title is required' })
  .trim()
  .min(1, 'Title is required')
  .max(200, 'Title must be at most 200 characters');

const description = z.string().max(10000, 'Description must be at most 10000 characters');
const status = z.enum(TASK_STATUSES, { error: `Status must be one of: ${TASK_STATUSES.join(', ')}` });
const priority = z.enum(TASK_PRIORITIES, { error: `Priority must be one of: ${TASK_PRIORITIES.join(', ')}` });
const points = z.union(
  TASK_POINTS.map((n) => z.literal(n)),
  { error: `Points must be one of: ${TASK_POINTS.join(', ')}` },
);

/** Free-text tags: each trimmed, 1–30 characters; duplicates (ignoring case) dropped; at most 10. */
const labels = z
  .array(z.string().trim().min(1, 'Each label must be 1–30 characters').max(30, 'Each label must be 1–30 characters'))
  .transform((list) => {
    const seen = new Set<string>();
    return list.filter((label) => {
      const lower = label.toLowerCase();
      if (seen.has(lower)) return false;
      seen.add(lower);
      return true;
    });
  })
  .refine((list) => list.length <= 10, 'At most 10 labels');

/** A calendar day "YYYY-MM-DD" in 2000–2100 (catches typos like 0202 or 20255), stored as midnight UTC. */
const dueDate = z.iso
  .date({ error: 'Due date must be a date like 2027-01-31' })
  .refine((day) => day >= '2000-01-01' && day <= '2100-12-31', 'Due date must be between the years 2000 and 2100')
  .transform((day) => new Date(`${day}T00:00:00.000Z`));

/** Order inside a column, chosen by the client between its new neighbours (see docs/api.md). */
const position = z.number({ error: 'Invalid position' }).finite('Invalid position').positive('Invalid position');

export const createTaskSchema = z.object({
  title,
  description: description.optional(),
  status: status.optional(),
  priority: priority.optional(),
  points: points.nullish(),
  assigneeId: objectId.nullish(),
  labels: labels.optional(),
  dueDate: dueDate.nullish(),
});

export const updateTaskSchema = z
  .object({
    title: title.optional(),
    description: description.optional(),
    status: status.optional(), // without `position`: the task goes to the bottom of the new column
    position: position.optional(),
    priority: priority.optional(),
    points: points.nullable().optional(), // null clears the estimate
    assigneeId: objectId.nullable().optional(), // null unassigns
    labels: labels.optional(), // replaces the task's labels
    dueDate: dueDate.nullable().optional(), // null clears it
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), { message: 'Nothing to update' });

/**
 * Alternative to PATCH with `position`: the column to drop into, and the task that will be just
 * above it (`beforeId`) and/or just below it (`afterId`). The server works out the position.
 */
export const moveTaskSchema = z.object({
  status,
  beforeId: objectId.nullish(),
  afterId: objectId.nullish(),
});

export const listTasksQuerySchema = z.object({
  status: status.optional(),
  priority: priority.optional(),
  // "me", "none" (unassigned) or a user id
  assignee: z.union([z.literal('me'), z.literal('none'), objectId]).optional(),
  label: z.string().trim().min(1).max(30).optional(),
  q: z.string().trim().max(100).optional(),
});

/** DT-42 */
export const TASK_KEY_PATTERN = /^([A-Z][A-Z0-9]{1,5})-(\d{1,9})$/;

// --- Comments -----------------------------------------------------------------------------

const commentBody = z
  .string({ error: 'Comment is required' })
  .trim()
  .min(1, 'Comment is required')
  .max(5000, 'Comment must be at most 5000 characters');

export const commentBodySchema = z.object({ body: commentBody });
export const commentParamsSchema = z.object({ commentId: objectId });

const checklistText = z
  .string({ error: 'Enter the item' })
  .trim()
  .min(1, 'Enter the item')
  .max(300, 'An item can be at most 300 characters');

export const checklistAddSchema = z.object({ text: checklistText });
export const checklistUpdateSchema = z
  .object({ text: checklistText.optional(), done: z.boolean().optional() })
  .refine((v) => v.text !== undefined || v.done !== undefined, { message: 'Nothing to change' });
export const checklistParamsSchema = z.object({ itemId: objectId });
export const checklistOrderSchema = z.object({ itemIds: z.array(objectId).max(50) });
export const listCommentsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: objectId.optional(), // nextCursor from the previous page
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type MoveTaskInput = z.infer<typeof moveTaskSchema>;
export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;
export type ListCommentsQuery = z.infer<typeof listCommentsQuerySchema>;

/** GET /tasks/insights: optional ?projectId= narrows the charts to one project. */
export const insightsQuerySchema = z.object({ projectId: objectId.optional() });
export type InsightsQuery = z.infer<typeof insightsQuerySchema>;

/** GET /tasks/search: the Ctrl+K palette. q is a title fragment, a key (WEB-12) or a number. */
export const searchTasksQuerySchema = z.object({
  q: z.string().trim().min(1).max(100),
  limit: z.coerce.number().int().min(1).max(20).default(8),
});
export type SearchTasksQuery = z.infer<typeof searchTasksQuerySchema>;
