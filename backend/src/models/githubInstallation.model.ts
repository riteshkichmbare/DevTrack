import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

export const INSTALLATION_STATUSES = ['active', 'suspended', 'deleted'] as const;

/**
 * A GitHub account (user or organization) that installed the DevTrack GitHub App.
 *
 * GitHub tells us about installations through webhooks, but not which DevTrack organization they
 * belong to: `organization` stays null until someone connects it ("Connect GitHub" flow, or
 * scripts/github-connect.ts in development). Events from an unconnected installation are ignored.
 */
const githubInstallationSchema = new Schema(
  {
    installationId: { type: Number, required: true, unique: true },
    account: {
      id: { type: Number, default: null },
      login: { type: String, default: null },
      type: { type: String, default: null }, // 'User' or 'Organization'
    },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', default: null },
    status: { type: String, enum: INSTALLATION_STATUSES, default: 'active' },
    repositorySelection: { type: String, default: null }, // 'all' or 'selected'
  },
  { timestamps: true },
);

githubInstallationSchema.index({ organization: 1 });

export type GithubInstallation = InferSchemaType<typeof githubInstallationSchema>;
export type GithubInstallationDocument = HydratedDocument<GithubInstallation>;

export const GithubInstallationModel = model('GithubInstallation', githubInstallationSchema);
