import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

/** The six board columns, in board order. "Open" means every status except `completed`. */
export const TASK_STATUSES = ['backlog', 'todo', 'in_progress', 'in_review', 'completed', 'blocked'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
/** Story points: the estimate scale (empty = not estimated). */
export const TASK_POINTS = [1, 2, 3, 5, 8, 13] as const;
export type TaskPoints = (typeof TASK_POINTS)[number];
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const CHECKLIST_MAX_ITEMS = 50;

/** One checklist item inside a task. The checklist's order is the array order. */
const checklistItemSchema = new Schema({
  text: { type: String, required: true, trim: true, minlength: 1, maxlength: 300 },
  done: { type: Boolean, default: false },
  doneBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  doneAt: { type: Date, default: null },
});

const taskSchema = new Schema(
  {
    // Data isolation: every query filters by organization and project (see loadTask).
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    // The 42 in DT-42. From the project's taskCounter; never reused, even after a delete.
    number: { type: Number, required: true, min: 1, immutable: true },
    title: { type: String, required: true, trim: true, minlength: 1, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 10000, default: '' },
    status: { type: String, enum: TASK_STATUSES, default: 'todo' },
    priority: { type: String, enum: TASK_PRIORITIES, default: 'medium' },
    // One person, always a member of the project (unassigned when they leave it).
    assignee: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    // Free-text tags like "frontend" (up to 10, duplicates ignoring case removed by the validator).
    labels: { type: [String], default: [] },
    // A calendar day (stored as midnight UTC), shown as "YYYY-MM-DD".
    dueDate: { type: Date, default: null },
    // Order inside its Kanban column: small numbers first, with gaps (see utils/taskPosition.ts).
    position: { type: Number, required: true },
    // For the dashboard and Month 3 rules ("completed but no merged PR", "stuck in review for 4 days").
    completedAt: { type: Date, default: null },
    points: { type: Number, enum: [...TASK_POINTS, null], default: null },
    statusChangedAt: { type: Date, default: () => new Date() },
    commentCount: { type: Number, default: 0, min: 0 },
    // Break the task down (at most CHECKLIST_MAX_ITEMS, enforced by the checklist endpoints).
    checklist: { type: [checklistItemSchema], default: [] },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

// DT-42 exists once. Also the lookup for task URLs and GitHub mentions.
taskSchema.index({ project: 1, number: 1 }, { unique: true });
// The Kanban board: a project's columns in order.
taskSchema.index({ project: 1, status: 1, position: 1 });
// "My tasks" across an organization.
taskSchema.index({ organization: 1, assignee: 1, status: 1 });
// Dashboard summary: an organization's tasks grouped by project.
taskSchema.index({ organization: 1, project: 1, status: 1 });

export type Task = InferSchemaType<typeof taskSchema>;
export type TaskDocument = HydratedDocument<Task>;

export const TaskModel = model('Task', taskSchema);
