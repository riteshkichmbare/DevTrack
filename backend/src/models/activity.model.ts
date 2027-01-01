import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

export const ACTIVITY_TYPES = [
  'created',
  'status',
  'assignee',
  'priority',
  'due_date',
  'title',
  'labels',
  'description',
  'github_linked',
  'pr_merged',
  'checklist_done',
  'points',
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

/**
 * One line of a task's history: "Priya moved this from To Do to In Review". `from` and `to` are
 * display text copied at the time (a status label, a person's name, a day), so old lines still
 * read correctly after people leave or things are renamed. Description text is never stored.
 */
const activitySchema = new Schema(
  {
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    task: { type: Schema.Types.ObjectId, ref: 'Task', required: true },
    actor: { type: Schema.Types.ObjectId, ref: 'User', default: null }, // null: GitHub
    actorName: { type: String, default: null },
    type: { type: String, enum: ACTIVITY_TYPES, required: true },
    from: { type: String, default: null, maxlength: 300 },
    to: { type: String, default: null, maxlength: 300 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

activitySchema.index({ task: 1, createdAt: -1 });
activitySchema.index({ organization: 1 });
activitySchema.index({ project: 1 });

export type Activity = InferSchemaType<typeof activitySchema>;
export type ActivityDocument = HydratedDocument<Activity>;
export const ActivityModel = model('Activity', activitySchema);
