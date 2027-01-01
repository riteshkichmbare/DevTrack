import type { ClientSession, Types } from 'mongoose';
import { MembershipModel } from '../models/membership.model.js';
import { OrganizationModel, type OrganizationDocument } from '../models/organization.model.js';
import { UserModel } from '../models/user.model.js';
import { ApiError } from './ApiError.js';
import { RESERVED_SLUGS, slugify, withRandomSuffix } from './slug.js';
import { runInTransaction } from './transaction.js';

const MAX_SLUG_ATTEMPTS = 5;

function isDuplicateSlugError(err: unknown): boolean {
  const e = err as { code?: number; keyPattern?: Record<string, unknown> } | null;
  return e?.code === 11000 && Boolean(e.keyPattern?.slug);
}

/** A slug that is not reserved and not used yet (the unique index is the final guard). */
async function findFreeSlug(base: string): Promise<string> {
  for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt++) {
    const candidate = attempt === 0 ? base : withRandomSuffix(base);
    if (RESERVED_SLUGS.has(candidate)) continue;
    if (!(await OrganizationModel.exists({ slug: candidate }))) return candidate;
  }
  return withRandomSuffix(withRandomSuffix(base));
}

/**
 * Creates an organization owned by `userId` and makes it their current organization.
 * Used by POST /organizations and by sign-up (when an organization name is given).
 */
export async function createOrganizationWithOwner(name: string, userId: Types.ObjectId): Promise<OrganizationDocument> {
  const baseSlug = slugify(name);

  for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt++) {
    const slug = await findFreeSlug(baseSlug);
    let created: OrganizationDocument | undefined;

    try {
      // Organization + owner membership + "current organization" are saved together or not at all,
      // so there can never be an organization without an owner.
      return await runInTransaction(async (session: ClientSession | undefined) => {
        const [org] = await OrganizationModel.create([{ name, slug, createdBy: userId }], { session });
        if (!session) created = org!; // no transaction: remember it so we can undo it by hand
        await MembershipModel.create([{ organization: org!._id, user: userId, role: 'owner' }], { session });
        await UserModel.updateOne({ _id: userId }, { lastOrganization: org!._id }, { session });
        return org!;
      });
    } catch (err) {
      // Database without transactions: undo the half-finished organization ourselves.
      // (With a transaction, MongoDB has already rolled everything back.)
      if (created) {
        await OrganizationModel.deleteOne({ _id: created._id }).catch(() => undefined);
        await MembershipModel.deleteMany({ organization: created._id }).catch(() => undefined);
      }
      // Someone took this slug a moment ago: try again with another one.
      if (isDuplicateSlugError(err)) continue;
      throw err;
    }
  }

  throw new ApiError(503, 'Could not create the organization, please try again', 'SLUG_UNAVAILABLE');
}
