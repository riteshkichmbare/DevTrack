import type { RequestHandler } from 'express';
import { ProjectModel, type ProjectDocument } from '../models/project.model.js';
import { ApiError } from '../utils/ApiError.js';
import { canManageProject } from '../utils/projectPermissions.js';
import { PROJECT_KEY_PATTERN } from '../utils/projectKey.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by loadProject on routes under /organizations/:orgId/projects/:projectId. */
      project?: ProjectDocument;
    }
  }
}

const OBJECT_ID = /^[a-f0-9]{24}$/i;

/**
 * Loads :projectId (an id or a project key), but ONLY from the organization in the URL (req.organization, checked by
 * requireOrgMember). A project id from another organization is simply "not found", even when
 * the user is a member of the organization in the URL. Must run after requireOrgMember.
 */
export const loadProject: RequestHandler = async (req, _res, next) => {
  const { projectId } = req.params;
  // :projectId is the id, or the project key (WEB) for readable links such as /app/acme/projects/WEB.
  const byKey = typeof projectId === 'string' && PROJECT_KEY_PATTERN.test(projectId.toUpperCase());
  if (typeof projectId !== 'string' || (!OBJECT_ID.test(projectId) && !byKey)) {
    return next(ApiError.notFound('Project not found'));
  }

  const organization = req.organization!._id;
  const project = OBJECT_ID.test(projectId)
    ? await ProjectModel.findOne({ _id: projectId, organization })
    : await ProjectModel.findOne({ key: projectId.toUpperCase(), organization });
  if (!project) return next(ApiError.notFound('Project not found'));

  req.project = project;
  next();
};

/** Owner, admin, or the project's lead (if they are a project manager). Must run after loadProject. */
export const requireProjectManager: RequestHandler = (req, _res, next) => {
  if (!canManageProject(req.membership!.role, req.user!._id, req.project!)) {
    return next(ApiError.forbidden('Only owners, admins and the project lead can do this'));
  }
  next();
};

/** Archived projects are read-only. Must run after loadProject. */
export const requireActiveProject: RequestHandler = (req, _res, next) => {
  if (req.project!.status === 'archived') {
    return next(new ApiError(409, 'This project is archived. Restore it to make changes.', 'PROJECT_ARCHIVED'));
  }
  next();
};
