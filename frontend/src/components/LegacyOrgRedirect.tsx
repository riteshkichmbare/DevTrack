import { Navigate, useLocation, useParams } from 'react-router-dom';
import { FullPageLoader } from '@/components/FullPageLoader';
import { useOrganization } from '@/hooks/useOrganizations';
import { useProject } from '@/hooks/useProjects';
import { OBJECT_ID, orgPath } from '@/lib/paths';

/**
 * Old links (/app/o/<orgId>/projects/<projectId>/board?task=<id>), still sent in notifications
 * and emails, are rewritten to readable URLs (/app/acme-labs/projects/WEB/board?task=<id>).
 */
export function LegacyOrgRedirect() {
  const { orgId = '', '*': rest = '' } = useParams<{ orgId: string; '*': string }>();
  const { search, hash } = useLocation();
  const projectMatch = /^projects\/([a-f0-9]{24})(\/.*)?$/i.exec(rest);
  const org = useOrganization(OBJECT_ID.test(orgId) ? orgId : undefined);
  const project = useProject(orgId, projectMatch?.[1]);

  if (!OBJECT_ID.test(orgId)) return <Navigate to="/app" replace />;
  if (org.isLoading || (projectMatch && project.isLoading)) return <FullPageLoader />;
  if (!org.data) return <Navigate to="/app" replace />;

  let sub = rest;
  if (projectMatch) {
    sub = project.data ? `projects/${project.data.key}${projectMatch[2] ?? ''}` : 'projects';
  }
  return <Navigate to={`${orgPath(org.data.slug, sub)}${search}${hash}`} replace />;
}
