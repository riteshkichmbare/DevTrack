import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

/** A GitHub repository the app can see through an installation. */
const repositorySchema = new Schema(
  {
    githubId: { type: Number, required: true, unique: true },
    installationId: { type: Number, required: true },
    /** Copied from the installation when it is connected, so queries by organization stay simple. */
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', default: null },
    name: { type: String, required: true },
    fullName: { type: String, required: true }, // "owner/name"
    private: { type: Boolean, default: false },
    htmlUrl: { type: String, default: null },
    defaultBranch: { type: String, default: null },
    /** Set when the repository is removed from the installation (kept for its history). */
    removedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

repositorySchema.index({ installationId: 1 });
repositorySchema.index({ organization: 1, fullName: 1 });

export type Repository = InferSchemaType<typeof repositorySchema>;
export type RepositoryDocument = HydratedDocument<Repository>;

export const RepositoryModel = model('Repository', repositorySchema);
