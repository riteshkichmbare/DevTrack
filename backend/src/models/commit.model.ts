import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

/** A commit pushed to a connected repository. Author emails are not stored. */
const commitSchema = new Schema(
  {
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    repository: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
    sha: { type: String, required: true },
    message: { type: String, default: '' },
    url: { type: String, default: null },
    authorName: { type: String, default: null },
    authorLogin: { type: String, default: null },
    committedAt: { type: Date, default: null },
    /** The branch it was first pushed to. */
    branch: { type: String, default: null },
  },
  { timestamps: true },
);

// The same commit pushed again (another branch, redelivery) is stored once.
commitSchema.index({ repository: 1, sha: 1 }, { unique: true });
commitSchema.index({ organization: 1, committedAt: -1 });

export type Commit = InferSchemaType<typeof commitSchema>;
export type CommitDocument = HydratedDocument<Commit>;

export const CommitModel = model('Commit', commitSchema);
