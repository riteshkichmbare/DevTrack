import type { RequestHandler } from 'express';
import { ProjectModel, type ProjectDocument } from '../models/project.model.js';
import { ApiError } from '../utils/ApiError.js';
import { canManageProject } from '../utils/projectPermissions.js';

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
 * Loads :projectId, but ONLY from the organization in the URL (req.organization, checked by
 * requireOrgMember). A project id from another organization is simply "not found", even when
 * the user is a member of the organization in the URL. Must run after requireOrgMember.
 */
export const loadProject: RequestHandler = async (req, _res, next) => {
  const { projectId } = req.params;
  if (typeof projectId !== 'string' || !OBJECT_ID.test(projectId)) {
    return next(ApiError.notFound('Project not found'));
  }

  const project = await ProjectModel.findOne({ _id: projectId, organization: req.organization!._id });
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
