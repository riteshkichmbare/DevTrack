import { useEffect } from 'react';
import { Link, Outlet, useParams } from 'react-router-dom';
import { Building2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useOrganization } from '@/hooks/useOrganizations';
import { setLastOrgId } from '@/lib/lastOrg';
import { getErrorMessage } from '@/lib/errors';
import { ApiRequestError } from '@/services/api';
import { FullPageLoader } from './FullPageLoader';
import { FormError } from './FormError';

/** Wraps /app/o/:orgId. Loads the organization; non-members get a "not found" screen. */
export function OrgRoute() {
  const { orgId } = useParams<{ orgId: string }>();
  const { data: org, isLoading, error } = useOrganization(orgId);

  useEffect(() => {
    if (org) setLastOrgId(org.id);
  }, [org]);

  if (isLoading) return <FullPageLoader />;

  if (error instanceof ApiRequestError && error.status === 404) {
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

  return <Outlet />;
}
