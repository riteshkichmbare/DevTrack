import { Navigate } from 'react-router-dom';
import { useOrganizations } from '@/hooks/useOrganizations';
import { getLastOrgId } from '@/lib/lastOrg';
import { getErrorMessage } from '@/lib/errors';
import { RouteSkeleton } from '@/components/PageSkeletons';
import { FormError } from './FormError';

/**
 * /app: picks where to go.
 * No organizations → onboarding; last used organization → reopen it; otherwise the first one.
 */
export function AppHome() {
  const { data: orgs, isLoading, error } = useOrganizations();

  if (isLoading) return <RouteSkeleton />;
  if (error) {
    return (
      <div className="mx-auto max-w-md p-8">
        <FormError message={getErrorMessage(error)} />
      </div>
    );
  }
  if (!orgs || orgs.length === 0) return <Navigate to="/onboarding" replace />;

  const lastId = getLastOrgId();
  const target = orgs.find((o) => o.id === lastId) ?? orgs[0]!;
  return <Navigate to={`/app/${target.slug}`} replace />;
}
