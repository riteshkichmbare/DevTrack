import { useEffect } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { Building2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCurrentOrg } from '@/hooks/useCurrentOrg';
import { setLastOrgId } from '@/lib/lastOrg';
import { getErrorMessage } from '@/lib/errors';
import { ApiRequestError } from '@/services/api';
import { RouteSkeleton } from '@/components/PageSkeletons';
import { FormError } from './FormError';

/** Wraps /app/:orgSlug. Loads the organization; non-members get a "not found" screen. */
export function OrgRoute() {
  const { org, isLoading, error, notFound } = useCurrentOrg();

  useEffect(() => {
    if (org) setLastOrgId(org.id);
  }, [org]);

  if (isLoading) return <RouteSkeleton />;

  if (notFound || (error instanceof ApiRequestError && error.status === 404)) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-20 text-center">
        <Building2 className="size-10 text-muted-foreground" />
        <h1 className="text-xl font-semibold">Organization not found</h1>
        <p className="text-sm text-muted-foreground">
          It may have been deleted, or you are not a member of it.
        </p>
        <Button asChild>
          <Link to="/app">Go to my organizations</Link>
        </Button>
      </div>
    );
  }

  if (error || !org) {
    return (
      <div className="mx-auto max-w-md p-8">
        <FormError message={getErrorMessage(error)} />
      </div>
    );
  }

  // Keyed by organization: switching remounts the pages, so no search, filter or picked project
  // carries over from the organization you just left.
  return <Outlet key={org.id} />;
}
