import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

export const TASK_LINK_KINDS = ['commit', 'pull_request'] as const;
export type TaskLinkKind = (typeof TASK_LINK_KINDS)[number];

/**
 * Links a task to a commit or pull request that mentions its key (WEB-12) in a commit message,
 * PR title, PR description or branch name.
 */
const taskLinkSchema = new Schema(
  {
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    task: { type: Schema.Types.ObjectId, ref: 'Task', required: true },
    kind: { type: String, enum: TASK_LINK_KINDS, required: true },
    /** The Commit or PullRequest _id, depending on `kind`. */
    target: { type: Schema.Types.ObjectId, required: true },
  },
  { timestamps: true },
);

// Mentioning a task twice (or redelivering an event) never makes a second link.
taskLinkSchema.index({ task: 1, kind: 1, target: 1 }, { unique: true });
taskLinkSchema.index({ organization: 1, target: 1 });

export type TaskLink = InferSchemaType<typeof taskLinkSchema>;
export type TaskLinkDocument = HydratedDocument<TaskLink>;

export const TaskLinkModel = model('TaskLink', taskLinkSchema);
