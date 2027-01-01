import type { ClientSession, Types } from 'mongoose';
import { AnnouncementModel } from '../models/announcement.model.js';
import { ActivityModel } from '../models/activity.model.js';
import { CommentModel } from '../models/comment.model.js';
import { CommitModel } from '../models/commit.model.js';
import { GithubInstallationModel } from '../models/githubInstallation.model.js';
import { InvitationModel } from '../models/invitation.model.js';
import { MembershipModel } from '../models/membership.model.js';
import { NotificationModel } from '../models/notification.model.js';
import { OrganizationModel } from '../models/organization.model.js';
import { ProjectModel } from '../models/project.model.js';
import { PullRequestModel } from '../models/pullRequest.model.js';
import { RepositoryModel } from '../models/repository.model.js';
import { TaskModel } from '../models/task.model.js';
import { TaskLinkModel } from '../models/taskLink.model.js';
import { UserModel } from '../models/user.model.js';

type Id = Types.ObjectId | string;

/**
 * Deletes an organization and everything inside it: projects, tasks, comments, invitations,
 * notifications, announcements, memberships and GitHub activity. Connected GitHub installations
 * and repositories are kept but disconnected (organization = null), so they can be connected to
 * another organization later.
 */
export async function deleteOrganizationAndContent(organizationId: Id, session?: ClientSession): Promise<void> {
  const filter = { organization: organizationId };
  await CommentModel.deleteMany(filter, { session });
  await ActivityModel.deleteMany(filter, { session });
  await TaskLinkModel.deleteMany(filter, { session });
  await TaskModel.deleteMany(filter, { session });
  await ProjectModel.deleteMany(filter, { session });
  await CommitModel.deleteMany(filter, { session });
  await PullRequestModel.deleteMany(filter, { session });
  await InvitationModel.deleteMany(filter, { session });
  await NotificationModel.deleteMany(filter, { session });
  await AnnouncementModel.deleteMany(filter, { session });
  await MembershipModel.deleteMany(filter, { session });
  await RepositoryModel.updateMany(filter, { $set: { organization: null } }, { session });
  await GithubInstallationModel.updateMany(filter, { $set: { organization: null } }, { session });
  await UserModel.updateMany({ lastOrganization: organizationId }, { $set: { lastOrganization: null } }, { session });
  await OrganizationModel.deleteOne({ _id: organizationId }, { session });
}
