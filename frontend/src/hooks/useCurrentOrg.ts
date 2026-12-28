import { useParams } from 'react-router-dom';
import { useOrganization } from './useOrganizations';

/**
 * The organization named in the URL (/app/o/:orgId/...).
 * Only use inside routes wrapped by <OrgRoute>, which guarantees it has loaded.
 */
export function useCurrentOrg() {
  const { orgId } = useParams<{ orgId: string }>();
  const query = useOrganization(orgId);
  return { orgId, org: query.data, isLoading: query.isLoading, error: query.error };
}
