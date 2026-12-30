import { useParams } from 'react-router-dom';
import { useOrganization, useOrganizations } from './useOrganizations';

/**
 * The organization named in the URL (/app/:orgSlug/...), found by its slug among the user's
 * organizations. Only use inside routes wrapped by <OrgRoute>, which guarantees it has loaded.
 */
export function useCurrentOrg() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const orgs = useOrganizations();
  const match = orgs.data?.find((o) => o.slug === orgSlug?.toLowerCase());
  const query = useOrganization(match?.id);
  return {
    orgId: match?.id,
    orgSlug: match?.slug ?? orgSlug ?? '',
    org: query.data,
    /** True while the list or the organization is loading. */
    isLoading: orgs.isLoading || (Boolean(match) && query.isLoading),
    /** Loaded, and the user has no organization with this slug. */
    notFound: Boolean(orgs.data) && !match,
    error: orgs.error ?? query.error,
  };
}
