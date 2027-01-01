import { disconnectUser } from '../realtime/io.js';
import type { Request, Response } from 'express';
import type { Types } from 'mongoose';
import { MembershipModel, hasRoleAtLeast, type MembershipDocument, type Role } from '../models/membership.model.js';
import { UserModel } from '../models/user.model.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { removeUserFromOrganizationProjects } from '../utils/projectMembership.js';
import type { UpdateMemberRoleInput } from '../validators/invitation.validators.js';

const OBJECT_ID = /^[a-f0-9]{24}$/i;

/** The target member's membership in the current organization, or 404. */
async function findTargetMembership(req: Request): Promise<MembershipDocument> {
  const { userId } = req.params;
  if (typeof userId !== 'string' || !OBJECT_ID.test(userId)) throw ApiError.notFound('Member not found');

  const membership = await MembershipModel.findOne({ organization: req.organization!._id, user: userId });
  if (!membership) throw ApiError.notFound('Member not found');
  return membership;
}

function countOwners(organizationId: Types.ObjectId) {
  return MembershipModel.countDocuments({ organization: organizationId, role: 'owner' });
}

function lastOwnerError(isSelf: boolean, action: 'demote' | 'remove') {
  const message = isSelf
    ? `You are the only owner. Make someone else an owner before you ${action === 'remove' ? 'leave' : 'change your role'}.`
    : 'An organization needs at least one owner. Make someone else an owner first.';
  return new ApiError(409, message, 'LAST_OWNER');
}

/**
 * PATCH /organizations/:orgId/members/:userId (owner or admin): change a member's role.
 *
 * - Only an owner can make someone an owner, or change an owner's role.
 * - The organization always keeps at least one owner.
 */
export async function updateMemberRole(req: Request, res: Response) {
  const { role: newRole } = res.locals.validated.body as UpdateMemberRoleInput;
  const actorRole = req.membership!.role as Role;
  const organizationId = req.organization!._id;
  const target = await findTargetMembership(req);
  const isSelf = String(target.user) === String(req.user!._id);
  const oldRole = target.role as Role;

  if (actorRole !== 'owner') {
    if (newRole === 'owner') throw ApiError.forbidden('Only an owner can make someone an owner');
    if (oldRole === 'owner') throw ApiError.forbidden("Only an owner can change an owner's role");
  }

  if (oldRole !== newRole) {
    const demotingOwner = oldRole === 'owner';
    if (demotingOwner && (await countOwners(organizationId)) <= 1) throw lastOwnerError(isSelf, 'demote');

    target.role = newRole;
    await target.save();

    // Two owners demoting each other at the same moment could both pass the check above: undo ours.
    if (demotingOwner && (await countOwners(organizationId)) === 0) {
      target.role = 'owner';
      await target.save();
      throw lastOwnerError(isSelf, 'demote');
    }
  }

  const user = await UserModel.findById(target.user).select('name email avatarUrl');
  sendSuccess(res, {
    member: {
      userId: String(target.user),
      name: user?.name ?? '',
      email: user?.email ?? '',
      avatarUrl: user?.avatarUrl ?? null,
      role: target.role,
      joinedAt: target.createdAt,
    },
  });
}

/**
 * DELETE /organizations/:orgId/members/:userId: remove a member (owner or admin),
 * or leave the organization (any member, with their own id).
 *
 * Admins cannot remove owners, and the last owner can neither be removed nor leave.
 */
export async function removeMember(req: Request, res: Response) {
  const actorRole = req.membership!.role as Role;
  const organizationId = req.organization!._id;
  const target = await findTargetMembership(req);
  const isSelf = String(target.user) === String(req.user!._id);

  if (!isSelf) {
    if (!hasRoleAtLeast(actorRole, 'admin')) throw ApiError.forbidden('Only owners and admins can remove members');
    if (target.role === 'owner' && actorRole !== 'owner') throw ApiError.forbidden('Only an owner can remove an owner');
  }

  const removingOwner = target.role === 'owner';
  if (removingOwner && (await countOwners(organizationId)) <= 1) throw lastOwnerError(isSelf, 'remove');

  await target.deleteOne();

  // Same race as in updateMemberRole: if no owner is left, put the membership back.
  if (removingOwner && (await countOwners(organizationId)) === 0) {
    await MembershipModel.create({
      _id: target._id,
      organization: organizationId,
      user: target.user,
      role: 'owner',
      createdAt: target.createdAt,
    });
    throw lastOwnerError(isSelf, 'remove');
  }

  // Take them off this organization's projects too (and clear them as lead).
  await removeUserFromOrganizationProjects(organizationId, target.user);

  // Do not reopen an organization they no longer belong to after their next login.
  await UserModel.updateOne({ _id: target.user, lastOrganization: organizationId }, { lastOrganization: null });

  disconnectUser(String(target.user)); // stop their live updates for this organization
  sendSuccess(res, { userId: String(target.user) });
}
