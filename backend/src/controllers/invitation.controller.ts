import { createHash, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import {
  INVITATION_TTL_MS,
  InvitationModel,
  type InvitationDocument,
} from '../models/invitation.model.js';
import { MembershipModel, ROLE_LABELS } from '../models/membership.model.js';
import { OrganizationModel } from '../models/organization.model.js';
import { UserModel } from '../models/user.model.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { invitationEmail } from '../utils/emailTemplates.js';
import { logger } from '../utils/logger.js';
import { mailer } from '../utils/mailer.js';
import { notify } from '../utils/notify.js';
import type { CreateInvitationInput } from '../validators/invitation.validators.js';

const TOKEN_FORMAT = /^[a-f0-9]{64}$/;
const OBJECT_ID = /^[a-f0-9]{24}$/i;

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000;
}

type NamedRef = { _id: unknown; name: string } | null;

/** The invitation as owners and admins see it in the pending list. Never includes the token. */
function toAdminResponse(invitation: InvitationDocument, invitedBy: NamedRef) {
  return {
    id: String(invitation._id),
    email: invitation.email,
    role: invitation.role,
    status: invitation.status,
    invitedBy: invitedBy ? { id: String(invitedBy._id), name: invitedBy.name } : null,
    expiresAt: invitation.expiresAt,
    createdAt: invitation.createdAt,
  };
}

// --- Owners and admins: /organizations/:orgId/invitations ----------------------------------

/**
 * POST /organizations/:orgId/invitations (owner or admin).
 * Sending again to the same email replaces the earlier pending invitation (its link stops working).
 */
export async function createInvitation(req: Request, res: Response) {
  const { email, role } = res.locals.validated.body as CreateInvitationInput;
  const organization = req.organization!;
  const inviter = req.user!;

  const existingUser = await UserModel.findOne({ email }).select('_id');
  if (existingUser && (await MembershipModel.exists({ organization: organization._id, user: existingUser._id }))) {
    throw new ApiError(409, 'This person is already a member of the organization', 'ALREADY_MEMBER');
  }

  await InvitationModel.updateMany(
    { organization: organization._id, email, status: 'pending' },
    { status: 'revoked' },
  );

  const token = randomBytes(32).toString('hex');
  let invitation: InvitationDocument;
  try {
    invitation = await InvitationModel.create({
      organization: organization._id,
      email,
      role,
      tokenHash: sha256(token),
      invitedBy: inviter._id,
      expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
    });
  } catch (err) {
    // Two invitations to the same email at the same moment: the partial unique index stops the second.
    if (isDuplicateKeyError(err)) throw ApiError.conflict('An invitation to this email was just sent');
    throw err;
  }

  const link = `${env.CLIENT_URL}/invite/${token}`;
  mailer
    .send(invitationEmail(email, inviter.name, organization.name, ROLE_LABELS[role], link))
    .catch((err: unknown) => logger.error('Failed to send invitation email:', err));

  // Someone who already has an account also sees it in the app. No link: invitation tokens are only
  // stored hashed, so the notification points to the email.
  if (existingUser) {
    await notify({
      type: 'invited_to_org',
      recipients: [existingUser._id],
      actor: inviter,
      organization: organization._id,
      data: { organizationName: organization.name },
    });
  }

  sendSuccess(res, { invitation: toAdminResponse(invitation, { _id: inviter._id, name: inviter.name }) }, 201);
}

/** GET /organizations/:orgId/invitations (owner or admin): pending invitations, newest first. */
export async function listInvitations(req: Request, res: Response) {
  const invitations = await InvitationModel.find({ organization: req.organization!._id, status: 'pending' })
    .sort({ createdAt: -1 })
    .populate<{ invitedBy: NamedRef }>('invitedBy', 'name');

  sendSuccess(res, {
    invitations: invitations.map((inv) => toAdminResponse(inv as unknown as InvitationDocument, inv.invitedBy)),
  });
}

/** DELETE /organizations/:orgId/invitations/:invitationId (owner or admin): the link stops working. */
export async function revokeInvitation(req: Request, res: Response) {
  const { invitationId } = req.params;
  if (typeof invitationId !== 'string' || !OBJECT_ID.test(invitationId)) {
    throw ApiError.notFound('Invitation not found');
  }

  // Scoped to this organization, so an admin of one organization cannot touch another's invitations.
  const invitation = await InvitationModel.findOneAndUpdate(
    { _id: invitationId, organization: req.organization!._id, status: 'pending' },
    { status: 'revoked' },
    { new: true },
  );
  if (!invitation) throw ApiError.notFound('Invitation not found');

  sendSuccess(res, { invitation: { id: String(invitation._id), status: invitation.status } });
}

// --- Anyone with the link: /invitations/:token ---------------------------------------------

/**
 * Finds the invitation for a link token and checks it can still be used.
 * Unknown → 404; expired, revoked or already answered → 410 with a code the frontend can explain.
 */
async function findUsableInvitation(token: unknown) {
  const notFound = new ApiError(404, 'This invitation link is not valid', 'INVITATION_NOT_FOUND');
  if (typeof token !== 'string' || !TOKEN_FORMAT.test(token)) throw notFound;

  const invitation = await InvitationModel.findOne({ tokenHash: sha256(token) })
    .populate<{ invitedBy: NamedRef }>('invitedBy', 'name');
  if (!invitation) throw notFound;

  const organization = await OrganizationModel.findById(invitation.organization);
  if (!organization) throw notFound;

  if (invitation.status === 'revoked') {
    throw new ApiError(410, 'This invitation was cancelled. Ask for a new one.', 'INVITATION_REVOKED');
  }
  if (invitation.status !== 'pending') {
    throw new ApiError(410, 'This invitation has already been used', 'INVITATION_USED');
  }
  if (invitation.expiresAt.getTime() <= Date.now()) {
    throw new ApiError(410, 'This invitation has expired. Ask for a new one.', 'INVITATION_EXPIRED');
  }

  return { invitation, organization };
}

/** Only the person the invitation was sent to can answer it. */
function assertInvitedUser(req: Request, invitedEmail: string) {
  if (req.user!.email !== invitedEmail) {
    throw new ApiError(
      403,
      `This invitation was sent to ${invitedEmail}. Log in with that email to answer it.`,
      'EMAIL_MISMATCH',
    );
  }
}

/** Marks a pending invitation as answered, exactly once (two clicks at the same moment cannot both win). */
async function claimInvitation(id: unknown, status: 'accepted' | 'declined', userId: unknown) {
  const claimed = await InvitationModel.findOneAndUpdate(
    { _id: id, status: 'pending', expiresAt: { $gt: new Date() } },
    { status, respondedBy: userId, respondedAt: new Date() },
    { new: true },
  );
  if (!claimed) throw new ApiError(410, 'This invitation has already been used', 'INVITATION_USED');
  return claimed;
}

/** GET /invitations/:token (no login needed): what the invitation page shows. */
export async function previewInvitation(req: Request, res: Response) {
  const { invitation, organization } = await findUsableInvitation(req.params.token);

  sendSuccess(res, {
    invitation: {
      email: invitation.email,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
      organization: { id: String(organization._id), name: organization.name },
      invitedBy: invitation.invitedBy ? { name: invitation.invitedBy.name } : null,
    },
  });
}

/** POST /invitations/:token/accept (logged in as the invited email): join the organization. */
export async function acceptInvitation(req: Request, res: Response) {
  const user = req.user!;
  const { invitation, organization } = await findUsableInvitation(req.params.token);
  assertInvitedUser(req, invitation.email);

  await claimInvitation(invitation._id, 'accepted', user._id);

  // Already a member (for example added another way meanwhile): keep their current role.
  let membership = await MembershipModel.findOne({ organization: organization._id, user: user._id });
  if (!membership) {
    try {
      membership = await MembershipModel.create({ organization: organization._id, user: user._id, role: invitation.role });
    } catch (err) {
      if (!isDuplicateKeyError(err)) {
        // Could not join: give the invitation back so the link still works.
        await InvitationModel.updateOne(
          { _id: invitation._id },
          { status: 'pending', respondedBy: null, respondedAt: null },
        ).catch(() => undefined);
        throw err;
      }
      membership = await MembershipModel.findOne({ organization: organization._id, user: user._id });
    }
  }

  await UserModel.updateOne({ _id: user._id }, { lastOrganization: organization._id });

  sendSuccess(res, { organization: { ...organization.toJSON(), role: membership!.role } });
}

/** POST /invitations/:token/decline (logged in as the invited email). */
export async function declineInvitation(req: Request, res: Response) {
  const { invitation } = await findUsableInvitation(req.params.token);
  assertInvitedUser(req, invitation.email);

  await claimInvitation(invitation._id, 'declined', req.user!._id);

  sendSuccess(res, { invitation: { status: 'declined' } });
}
