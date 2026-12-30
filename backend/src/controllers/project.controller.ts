import type { Request, Response } from 'express';
import { notify } from '../utils/notify.js';
import type { Types } from 'mongoose';
import { MembershipModel } from '../models/membership.model.js';
import { ProjectModel, type ProjectDocument } from '../models/project.model.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { canEditTasks, canManageProject } from '../utils/projectPermissions.js';
import { PUBLIC_USER_FIELDS, toPerson, type PublicUser } from '../utils/publicUser.js';
import { deleteProjectContent, unassignUserFromProjectTasks } from '../utils/taskCleanup.js';
import { runInTransaction } from '../utils/transaction.js';
import { keyWithNumber, suggestKey } from '../utils/projectKey.js';
import type {
  AddProjectMemberInput,
  CreateProjectInput,
  KeySuggestionQuery,
  ListProjectsQuery,
  UpdateProjectInput,
} from '../validators/project.validators.js';

// --- Helpers -------------------------------------------------------------------------------

/** Loads the lead and members' public profiles (never passwords or tokens). */
async function populatePeople(project: ProjectDocument) {
  await project.populate([
    { path: 'lead', select: PUBLIC_USER_FIELDS },
    { path: 'members.user', select: PUBLIC_USER_FIELDS },
  ]);
  return project;
}

/**
 * The project as the client sees it. `canManage` tells the UI whether to show edit buttons
 * for the current user (the server still checks every request).
 */
function toResponse(project: ProjectDocument, req: Request) {
  const lead = project.lead as unknown as PublicUser | null;
  const members = (project.members as unknown as { user: PublicUser | null; addedAt: Date }[])
    .filter((m) => m.user) // a deleted user account
    .map((m) => ({ ...toPerson(m.user!), addedAt: m.addedAt }));
  const leadId = lead ? lead._id : null;

  return {
    id: String(project._id),
    organizationId: String(project.organization),
    name: project.name,
    key: project.key,
    description: project.description ?? '',
    status: project.status,
    archivedAt: project.archivedAt ?? null,
    lead: lead ? toPerson(lead) : null,
    members,
    memberCount: members.length,
    createdBy: String(project.createdBy),
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    canManage: canManageProject(req.membership!.role, req.user!._id, { lead: leadId }),
    // Create, edit and move tasks, and comment: project members and managers.
    canEditTasks: canEditTasks(req.membership!.role, req.user!._id, {
      lead: leadId,
      members: members.map((m) => ({ user: m.userId })),
    }),
  };
}

function isDuplicateKeyError(err: unknown): boolean {
  const e = err as { code?: number; keyPattern?: Record<string, unknown> } | null;
  return e?.code === 11000 && Boolean(e.keyPattern?.key);
}

/**
 * Throws 400 unless every id belongs to a member of the organization. The message does not
 * say which id failed or whether that user exists, so it cannot be used to probe other teams.
 */
async function assertOrganizationMembers(organizationId: Types.ObjectId, userIds: string[]) {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return;
  const count = await MembershipModel.countDocuments({ organization: organizationId, user: { $in: unique } });
  if (count !== unique.length) {
    throw ApiError.badRequest('Only members of this organization can be added to a project');
  }
}

/** The first free key in this organization: "WEB", then "WEB2", "WEB3"... */
async function findFreeKey(organizationId: Types.ObjectId, base: string): Promise<string> {
  for (let n = 1; n < 100; n++) {
    const candidate = n === 1 ? base : keyWithNumber(base, n);
    if (!(await ProjectModel.exists({ organization: organizationId, key: candidate }))) return candidate;
  }
  throw new ApiError(409, 'Could not find a free project key, please choose one', 'CONFLICT');
}

// --- Handlers ------------------------------------------------------------------------------

/** GET /projects?status=active|archived&mine=true */
export async function listProjects(req: Request, res: Response) {
  const { status, mine } = res.locals.validated.query as ListProjectsQuery;

  const filter: Record<string, unknown> = { organization: req.organization!._id, status };
  if (mine) filter['members.user'] = req.user!._id;

  const projects = await ProjectModel.find(filter)
    .collation({ locale: 'en', strength: 2 }) // sort A-Z ignoring upper/lower case
    .sort(status === 'archived' ? { archivedAt: -1 } : { name: 1 })
    .populate([
      { path: 'lead', select: PUBLIC_USER_FIELDS },
      { path: 'members.user', select: PUBLIC_USER_FIELDS },
    ]);

  sendSuccess(res, { projects: projects.map((p) => toResponse(p, req)) });
}

/** GET /projects/key-suggestion?name=... -> a free key for the "New project" form. */
export async function suggestProjectKey(req: Request, res: Response) {
  const { name } = res.locals.validated.query as KeySuggestionQuery;
  const key = await findFreeKey(req.organization!._id, suggestKey(name));
  sendSuccess(res, { key });
}

/** Tells new project members (not the person who added them). */
async function notifyAddedToProject(req: Request, project: ProjectDocument, userIds: string[]) {
  await notify({
    type: 'added_to_project',
    recipients: userIds,
    actor: req.user!,
    organization: project.organization,
    project: project._id,
    data: { projectName: project.name, organizationName: req.organization?.name ?? null },
    link: `/app/o/${String(project.organization)}/projects/${String(project._id)}`,
  });
}

/** POST /projects (owner, admin, project manager). The creator and the lead always become members. */
export async function createProject(req: Request, res: Response) {
  const input = res.locals.validated.body as CreateProjectInput;
  const organizationId = req.organization!._id;
  const userId = String(req.user!._id);

  const leadId = input.leadId ?? null;
  const memberIds = [...new Set([userId, ...(leadId ? [leadId] : []), ...(input.memberIds ?? [])])];
  await assertOrganizationMembers(organizationId, memberIds);

  if (input.key && (await ProjectModel.exists({ organization: organizationId, key: input.key }))) {
    throw ApiError.conflict(`The key ${input.key} is already used by another project`);
  }

  // Retry only for automatic keys: another project may take the same key at the same moment.
  for (let attempt = 0; attempt < 3; attempt++) {
    const key = input.key ?? (await findFreeKey(organizationId, suggestKey(input.name)));
    try {
      const project = await ProjectModel.create({
        organization: organizationId, // always from the URL, never from the request body
        name: input.name,
        key,
        description: input.description ?? '',
        lead: leadId,
        members: memberIds.map((id) => ({ user: id })),
        createdBy: userId,
      });
      await notifyAddedToProject(req, project, memberIds);
      return sendSuccess(res, { project: toResponse(await populatePeople(project), req) }, 201);
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
      if (input.key) throw ApiError.conflict(`The key ${input.key} is already used by another project`);
    }
  }
  throw new ApiError(409, 'Could not create the project, please try again', 'CONFLICT');
}

/** GET /projects/:projectId */
export async function getProject(req: Request, res: Response) {
  sendSuccess(res, { project: toResponse(await populatePeople(req.project!), req) });
}

/** PATCH /projects/:projectId (manager, active projects only). The key cannot change. */
export async function updateProject(req: Request, res: Response) {
  const input = res.locals.validated.body as UpdateProjectInput;
  const project = req.project!;

  if (input.name !== undefined) project.name = input.name;
  if (input.description !== undefined) project.description = input.description;

  if (input.leadId !== undefined) {
    if (input.leadId === null) {
      project.lead = null;
    } else {
      await assertOrganizationMembers(project.organization, [input.leadId]);
      project.set('lead', input.leadId);
      // The lead always works on the project.
      if (!project.members.some((m) => String(m.user) === input.leadId)) {
        project.members.push({ user: input.leadId, addedAt: new Date() });
      }
    }
  }

  await project.save();
  sendSuccess(res, { project: toResponse(await populatePeople(project), req) });
}

/** POST /projects/:projectId/archive (manager). Archiving twice is harmless. */
export async function archiveProject(req: Request, res: Response) {
  const project = req.project!;
  if (project.status !== 'archived') {
    project.status = 'archived';
    project.archivedAt = new Date();
    project.set('archivedBy', req.user!._id);
    await project.save();
  }
  sendSuccess(res, { project: toResponse(await populatePeople(project), req) });
}

/** POST /projects/:projectId/restore (manager). */
export async function restoreProject(req: Request, res: Response) {
  const project = req.project!;
  if (project.status !== 'active') {
    project.status = 'active';
    project.archivedAt = null;
    project.archivedBy = null;
    await project.save();
  }
  sendSuccess(res, { project: toResponse(await populatePeople(project), req) });
}

/** DELETE /projects/:projectId (owner, admin). Only archived projects: two deliberate steps. */
export async function deleteProject(req: Request, res: Response) {
  const project = req.project!;
  if (project.status !== 'archived') {
    throw new ApiError(409, 'Archive the project before deleting it', 'PROJECT_NOT_ARCHIVED');
  }
  // Its tasks and comments go with it: all or nothing.
  await runInTransaction(async (session) => {
    await deleteProjectContent(project._id, session);
    await ProjectModel.deleteOne({ _id: project._id, organization: project.organization }, { session });
  });
  sendSuccess(res, null);
}

/** POST /projects/:projectId/members (manager, active projects only). Adding twice is harmless. */
export async function addProjectMember(req: Request, res: Response) {
  const { userId } = res.locals.validated.body as AddProjectMemberInput;
  const project = req.project!;

  await assertOrganizationMembers(project.organization, [userId]);

  // Atomic "add if not already there", safe against two people adding at the same moment.
  const added = await ProjectModel.updateOne(
    { _id: project._id, 'members.user': { $ne: userId } },
    { $push: { members: { user: userId, addedAt: new Date() } } },
  );
  if (added.modifiedCount > 0) await notifyAddedToProject(req, project, [userId]);

  const updated = await ProjectModel.findById(project._id);
  sendSuccess(res, { project: toResponse(await populatePeople(updated!), req) });
}

/** DELETE /projects/:projectId/members/:userId (manager, active projects only). Also clears the lead. */
export async function removeProjectMember(req: Request, res: Response) {
  const project = req.project!;
  const { userId } = res.locals.validated.params as { userId: string };

  await ProjectModel.updateOne({ _id: project._id }, { $pull: { members: { user: userId } } });
  await ProjectModel.updateOne({ _id: project._id, lead: userId }, { $set: { lead: null } });
  await unassignUserFromProjectTasks(project._id, userId);

  const updated = await ProjectModel.findById(project._id);
  sendSuccess(res, { project: toResponse(await populatePeople(updated!), req) });
}
