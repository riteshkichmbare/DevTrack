import { Link, Outlet, useOutletContext, useParams } from 'react-router-dom';
import { FolderX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FullPageLoader } from '@/components/FullPageLoader';
import { FormError } from '@/components/FormError';
import { useCurrentOrg } from '@/hooks/useCurrentOrg';
import { useProject } from '@/hooks/useProjects';
import { getErrorMessage } from '@/lib/errors';
import { OBJECT_ID, orgPath } from '@/lib/paths';
import { ApiRequestError } from '@/services/api';

type ProjectContext = { projectId: string };

/**
 * Wraps /app/:orgSlug/projects/:projectKey. Turns the key in the URL (WEB) into the project's id
 * for the pages below, which read it with useProjectIdParam().
 */
export function ProjectKeyRoute() {
  const { projectKey = '' } = useParams<{ projectKey: string }>();
  const { orgId, orgSlug } = useCurrentOrg();
  const isId = OBJECT_ID.test(projectKey);
  const lookup = useProject(orgId ?? '', isId ? undefined : projectKey.toUpperCase());

  if (isId) return <Outlet context={{ projectId: projectKey } satisfies ProjectContext} />;
  if (lookup.isLoading) return <FullPageLoader />;

  if (lookup.error instanceof ApiRequestError && lookup.error.status === 404) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-20 text-center">
        <FolderX className="size-10 text-muted-foreground" />
        <h1 className="text-xl font-semibold">Project not found</h1>
        <p className="text-sm text-muted-foreground">
          There is no project <span className="font-mono">{projectKey.toUpperCase()}</span> in this organization.
        </p>
        <Button asChild>
          <Link to={orgPath(orgSlug, 'projects')}>Back to projects</Link>
        </Button>
      </div>
    );
  }
  if (lookup.error || !lookup.data) {
    return (
      <div className="mx-auto max-w-md p-8">
        <FormError message={getErrorMessage(lookup.error)} />
      </div>
    );
  }

  return <Outlet context={{ projectId: lookup.data.id } satisfies ProjectContext} />;
}

/** The project id for pages under <ProjectKeyRoute>. */
export function useProjectIdParam(): string {
  return useOutletContext<ProjectContext>().projectId;
}
