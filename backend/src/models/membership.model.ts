import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

/** From most to least powerful. The role lives on the membership: one user can be an owner here and a member there. */
export const ROLES = ['owner', 'admin', 'member'] as const;
export type Role = (typeof ROLES)[number];

/** Higher number = more power. Used by requireRole('admin') to mean "admin or higher". */
export const ROLE_RANK: Record<Role, number> = { member: 1, admin: 2, owner: 3 };

export function hasRoleAtLeast(role: Role, minimum: Role): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[minimum];
}

/** Links a user to an organization (many-to-many), with their role in it. */
const membershipSchema = new Schema(
  {
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ROLES, required: true },
  },
  { timestamps: true },
);

// A user can be in an organization only once.
membershipSchema.index({ organization: 1, user: 1 }, { unique: true });
// Fast "list my organizations".
membershipSchema.index({ user: 1 });

export type Membership = InferSchemaType<typeof membershipSchema>;
export type MembershipDocument = HydratedDocument<Membership>;

export const MembershipModel = model('Membership', membershipSchema);
