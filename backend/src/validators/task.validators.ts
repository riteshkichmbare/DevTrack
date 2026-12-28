import { z } from 'zod';
import { TASK_PRIORITIES, TASK_STATUSES } from '../models/task.model.js';

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');

const title = z
  .string({ error: 'Title is required' })
  .trim()
  .min(1, 'Title is required')
  .max(200, 'Title must be at most 200 characters');

const description = z.string().trim().max(10000, 'Description must be at most 10000 characters');
const status = z.enum(TASK_STATUSES, { error: `Status must be one of: ${TASK_STATUSES.join(', ')}` });
const priority = z.enum(TASK_PRIORITIES, { error: `Priority must be one of: ${TASK_PRIORITIES.join(', ')}` });
const labelIds = z.array(objectId).max(20, 'At most 20 labels per task');

/** A calendar day "YYYY-MM-DD", stored as midnight UTC. */
const dueDate = z.iso
  .date({ error: 'Due date must be a date like 2027-01-31' })
  .transform((day) => new Date(`${day}T00:00:00.000Z`));

export const createTaskSchema = z.object({
  title,
  description: description.optional(),
  status: status.optional(),
  priority: priority.optional(),
  assigneeId: objectId.nullish(),
  labelIds: labelIds.optional(),
  dueDate: dueDate.nullish(),
});

export const updateTaskSchema = z
  .object({
    title: title.optional(),
    description: description.optional(),
    status: status.optional(), // moves the task to the bottom of the new column
    priority: priority.optional(),
    assigneeId: objectId.nullable().optional(), // null unassigns
    labelIds: labelIds.optional(), // replaces the task's labels
    dueDate: dueDate.nullable().optional(), // null clears it
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), { message: 'Nothing to update' });

/**
 * Kanban drag: the column to drop into, and the task that will be just above it (`beforeId`)
 * and/or just below it (`afterId`). Neither: the bottom of the column.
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
  label: objectId.optional(),
  q: z.string().trim().max(100).optional(),
});

/** :taskNumber must be a positive whole number; anything else is "not found". */
export const taskNumberSchema = z.coerce.number().int().positive();

/** DT-42 */
export const TASK_KEY_PATTERN = /^([A-Z][A-Z0-9]{1,5})-(\d{1,9})$/;

// --- Labels -------------------------------------------------------------------------------

const labelName = z
  .string({ error: 'Label name is required' })
  .trim()
  .min(1, 'Label name is required')
  .max(30, 'Label name must be at most 30 characters');

const labelColor = z
  .string({ error: 'Color is required' })
  .trim()
  .toLowerCase()
  .regex(/^#[0-9a-f]{6}$/, 'Color must be a hex color like #22c55e');

export const createLabelSchema = z.object({ name: labelName, color: labelColor });
export const updateLabelSchema = z
  .object({ name: labelName.optional(), color: labelColor.optional() })
  .refine((data) => data.name !== undefined || data.color !== undefined, { message: 'Nothing to update' });
export const labelParamsSchema = z.object({ labelId: objectId });

// --- Comments -----------------------------------------------------------------------------

const commentBody = z
  .string({ error: 'Comment is required' })
  .trim()
  .min(1, 'Comment is required')
  .max(5000, 'Comment must be at most 5000 characters');

export const commentBodySchema = z.object({ body: commentBody });
export const commentParamsSchema = z.object({ commentId: objectId });
export const listCommentsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: objectId.optional(), // nextCursor from the previous page
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type MoveTaskInput = z.infer<typeof moveTaskSchema>;
export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;
export type CreateLabelInput = z.infer<typeof createLabelSchema>;
export type UpdateLabelInput = z.infer<typeof updateLabelSchema>;
export type ListCommentsQuery = z.infer<typeof listCommentsQuerySchema>;
