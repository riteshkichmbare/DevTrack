import type { Request, Response } from 'express';
import type { ClientSession } from 'mongoose';
import { MembershipModel, type Role } from '../models/membership.model.js';
import { OrganizationModel, type OrganizationDocument } from '../models/organization.model.js';
import { UserModel } from '../models/user.model.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { RESERVED_SLUGS, slugify, withRandomSuffix } from '../utils/slug.js';
import { runInTransaction } from '../utils/transaction.js';
import type { CreateOrganizationInput, UpdateOrganizationInput } from '../validators/organization.validators.js';

const MAX_SLUG_ATTEMPTS = 5;

/** The organization as the client sees it: its fields plus the current user's role in it. */
function toResponse(organization: OrganizationDocument, role: Role) {
  return { ...organization.toJSON(), role };
}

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

/** POST /organizations: the creator becomes the owner, and it becomes their current organization. */
export async function createOrganization(req: Request, res: Response) {
  const { name } = res.locals.validated.body as CreateOrganizationInput;
  const user = req.user!;
  const baseSlug = slugify(name);

  for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt++) {
    const slug = await findFreeSlug(baseSlug);
    let created: OrganizationDocument | undefined;

    try {
      // Organization + owner membership + "current organization" are saved together or not at all,
      // so there can never be an organization without an owner.
      const organization = await runInTransaction(async (session: ClientSession | undefined) => {
        const [org] = await OrganizationModel.create([{ name, slug, createdBy: user._id }], { session });
        if (!session) created = org!; // no transaction: remember it so we can undo it by hand
        await MembershipModel.create([{ organization: org!._id, user: user._id, role: 'owner' }], { session });
        await UserModel.updateOne({ _id: user._id }, { lastOrganization: org!._id }, { session });
        return org!;
      });
      return sendSuccess(res, { organization: toResponse(organization, 'owner') }, 201);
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

/** GET /organizations: every organization the user belongs to, with their role in each. */
export async function listOrganizations(req: Request, res: Response) {
  const memberships = await MembershipModel.find({ user: req.user!._id })
    .sort({ createdAt: 1 })
    .populate<{ organization: OrganizationDocument | null }>('organization');

  const organizations = memberships
    .filter((m) => m.organization) // skip memberships whose organization was deleted
    .map((m) => toResponse(m.organization!, m.role));

  sendSuccess(res, { organizations });
}

/** GET /organizations/:orgId (members only, checked by requireOrgMember). */
export function getOrganization(req: Request, res: Response) {
  sendSuccess(res, { organization: toResponse(req.organization!, req.membership!.role) });
}

/** PATCH /organizations/:orgId (admin or owner). Renaming keeps the slug, so links keep working. */
export async function updateOrganization(req: Request, res: Response) {
  const { name } = res.locals.validated.body as UpdateOrganizationInput;
  const organization = req.organization!;

  organization.name = name;
  await organization.save();

  sendSuccess(res, { organization: toResponse(organization, req.membership!.role) });
}

type MemberUser = { _id: unknown; name: string; email: string; avatarUrl?: string | null };

/** GET /organizations/:orgId/members (any member): everyone in the organization, oldest member first. */
export async function listMembers(req: Request, res: Response) {
  const memberships = await MembershipModel.find({ organization: req.organization!._id })
    .sort({ createdAt: 1 })
    // Only public profile fields: never passwords, Google ids or reset tokens.
    .populate<{ user: MemberUser | null }>('user', 'name email avatarUrl');

  const members = memberships
    .filter((m) => m.user) // skip memberships whose user account was deleted
    .map((m) => ({
      userId: String(m.user!._id),
      name: m.user!.name,
      email: m.user!.email,
      avatarUrl: m.user!.avatarUrl ?? null,
      role: m.role,
      joinedAt: m.createdAt,
    }));

  sendSuccess(res, { members });
}

/** POST /organizations/:orgId/switch: remember this as the organization to open after login. */
export async function switchOrganization(req: Request, res: Response) {
  const organization = req.organization!;
  await UserModel.updateOne({ _id: req.user!._id }, { lastOrganization: organization._id });

  sendSuccess(res, { organization: toResponse(organization, req.membership!.role) });
}
