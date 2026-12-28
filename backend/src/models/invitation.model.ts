import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import type { Role } from './membership.model.js';

/** Roles that can be given through an invitation. Owners are made by changing a member's role. */
export const INVITABLE_ROLES = ['admin', 'project_manager', 'developer'] as const satisfies readonly Role[];
export type InvitableRole = (typeof INVITABLE_ROLES)[number];

export const INVITATION_STATUSES = ['pending', 'accepted', 'declined', 'revoked'] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

/** How long an invitation link works. */
export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * An invitation to join an organization, sent by email.
 *
 * The emailed link holds a random token; only its SHA-256 hash is stored here, so someone who
 * reads the database cannot use the links.
 */
const invitationSchema = new Schema(
  {
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    role: { type: String, enum: INVITABLE_ROLES, required: true },
    tokenHash: { type: String, required: true, unique: true, select: false },
    invitedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: INVITATION_STATUSES, default: 'pending', required: true },
    expiresAt: { type: Date, required: true },
    // Who accepted or declined, and when.
    respondedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    respondedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// At most one pending invitation per organization and email (sending again replaces the old one).
invitationSchema.index(
  { organization: 1, email: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } },
);

export type Invitation = InferSchemaType<typeof invitationSchema>;
export type InvitationDocument = HydratedDocument<Invitation>;

export const InvitationModel = model('Invitation', invitationSchema);
