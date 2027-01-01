import type { Request, Response } from 'express';
import { MembershipModel, type Role } from '../models/membership.model.js';
import type { OrganizationDocument } from '../models/organization.model.js';
import { UserModel } from '../models/user.model.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { createOrganizationWithOwner } from '../utils/createOrganization.js';
import type { CreateOrganizationInput, UpdateOrganizationInput } from '../validators/organization.validators.js';

/** The organization as the client sees it: its fields plus the current user's role in it. */
function toResponse(organization: OrganizationDocument, role: Role) {
  return { ...organization.toJSON(), role };
}

/** POST /organizations: the creator becomes the owner, and it becomes their current organization. */
export async function createOrganization(req: Request, res: Response) {
  const { name } = res.locals.validated.body as CreateOrganizationInput;
  const organization = await createOrganizationWithOwner(name, req.user!._id);
  sendSuccess(res, { organization: toResponse(organization, 'owner') }, 201);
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
