import { useQuery } from '@tanstack/react-query';
import { listMembers } from '@/services/organizations';

/** Everyone in the organization (GET /organizations/:orgId/members). Used by the project member pickers. */
export function useOrgMembers(orgId: string) {
  return useQuery({
    queryKey: ['organizations', orgId, 'members'],
    queryFn: () => listMembers(orgId),
  });
}
