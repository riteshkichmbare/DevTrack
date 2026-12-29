import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

export const REVIEW_DECISIONS = ['none', 'approved', 'changes_requested'] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

/** The latest approving / change-requesting review of each reviewer. */
const reviewSchema = new Schema(
  {
    login: { type: String, required: true },
    state: { type: String, enum: ['approved', 'changes_requested'], required: true },
    submittedAt: { type: Date, default: null },
  },
  { _id: false },
);

/** A pull request in a connected repository, as of the latest webhook event. */
const pullRequestSchema = new Schema(
  {
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    repository: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
    githubId: { type: Number, required: true },
    number: { type: Number, required: true },
    title: { type: String, default: '' },
    body: { type: String, default: '' },
    url: { type: String, default: null },
    state: { type: String, enum: ['open', 'closed'], default: 'open' },
    draft: { type: Boolean, default: false },
    merged: { type: Boolean, default: false },
    mergedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
    openedAt: { type: Date, default: null },
    authorLogin: { type: String, default: null },
    headRef: { type: String, default: null },
    baseRef: { type: String, default: null },
    reviews: { type: [reviewSchema], default: [] },
    reviewDecision: { type: String, enum: REVIEW_DECISIONS, default: 'none' },
    /** GitHub's updated_at of the data stored here: older events (out of order) do not overwrite it. */
    githubUpdatedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

pullRequestSchema.index({ repository: 1, number: 1 }, { unique: true });
pullRequestSchema.index({ organization: 1, state: 1 });

export type PullRequest = InferSchemaType<typeof pullRequestSchema>;
export type PullRequestDocument = HydratedDocument<PullRequest>;

export const PullRequestModel = model('PullRequest', pullRequestSchema);
