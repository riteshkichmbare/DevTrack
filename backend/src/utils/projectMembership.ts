import type { ClientSession, Types } from 'mongoose';
import { ProjectModel } from '../models/project.model.js';

/**
 * Call this whenever a user leaves or is removed from an organization (Week 3 invitations /
 * members work): takes them off every project of that organization and clears them as lead.
 * Pass the session when it runs inside a transaction.
 */
export async function removeUserFromOrganizationProjects(
  organizationId: Types.ObjectId | string,
  userId: Types.ObjectId | string,
  session?: ClientSession,
): Promise<void> {
  await ProjectModel.updateMany(
    { organization: organizationId, 'members.user': userId },
    { $pull: { members: { user: userId } } },
    { session },
  );
  await ProjectModel.updateMany({ organization: organizationId, lead: userId }, { $set: { lead: null } }, { session });
}
