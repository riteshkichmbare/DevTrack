import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

/**
 * Comments live in their own collection, not inside the task: a busy task can collect many
 * comments, and a MongoDB document has a size limit (16 MB).
 */
const commentSchema = new Schema(
  {
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    task: { type: Schema.Types.ObjectId, ref: 'Task', required: true },
    author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    body: { type: String, required: true, trim: true, minlength: 1, maxlength: 5000 },
    editedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// A task's comments, oldest first (_id grows with time, so it is the page cursor).
commentSchema.index({ task: 1, _id: 1 });

export type Comment = InferSchemaType<typeof commentSchema>;
export type CommentDocument = HydratedDocument<Comment>;

export const CommentModel = model('Comment', commentSchema);
