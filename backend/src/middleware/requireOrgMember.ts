import type { RequestHandler } from 'express';
import { MembershipModel, type MembershipDocument } from '../models/membership.model.js';
import { OrganizationModel, type OrganizationDocument } from '../models/organization.model.js';
import { ApiError } from '../utils/ApiError.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by requireOrgMember on routes under /organizations/:orgId. */
      organization?: OrganizationDocument;
      /** The current user's membership (and so their role) in req.organization. */
      membership?: MembershipDocument;
    }
  }
}

const OBJECT_ID = /^[a-f0-9]{24}$/i;

/**
 * Lets the request through only if the logged-in user is a member of :orgId.
 *
 * "Not a member" and "does not exist" give the SAME 404, so outsiders cannot even
 * find out whether an organization exists. Must run after requireAuth.
 */
export const requireOrgMember: RequestHandler = async (req, _res, next) => {
  const orgId = req.params.orgId;
  const notFound = () => next(ApiError.notFound('Organization not found'));

  if (!req.user) return next(ApiError.unauthorized());
  if (typeof orgId !== 'string' || !OBJECT_ID.test(orgId)) return notFound();

  const membership = await MembershipModel.findOne({ organization: orgId, user: req.user._id });
  if (!membership) return notFound();

  const organization = await OrganizationModel.findById(orgId);
  if (!organization) return notFound();

  req.organization = organization;
  req.membership = membership;
  next();
};
