import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as orgService from '@/services/organizations';
import { ORGS_QUERY_KEY, orgQueryKey } from './useOrganizations';
import { clearLastOrgId, getLastOrgId } from '@/lib/lastOrg';
import type { Member, Organization, OrgRole } from '@/types/organization';

export const membersQueryKey = (orgId: string) => ['organizations', orgId, 'members'] as const;

/** Everyone in the organization. */
export function useMembers(orgId: string | undefined) {
  return useQuery({
    queryKey: membersQueryKey(orgId ?? ''),
    queryFn: () => orgService.listMembers(orgId!),
    enabled: Boolean(orgId),
  });
}

export function useUpdateMemberRole(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: OrgRole }) =>
      orgService.updateMemberRole(orgId, userId, role),
    onSuccess: (member) => {
      queryClient.setQueryData<Member[]>(membersQueryKey(orgId), (old) =>
        old?.map((m) => (m.userId === member.userId ? member : m)),
      );
      // My own role may have changed: reload the organization (its `role` field) too.
      void queryClient.invalidateQueries({ queryKey: orgQueryKey(orgId), exact: true });
      void queryClient.invalidateQueries({ queryKey: ORGS_QUERY_KEY, exact: true });
    },
  });
}

export function useRemoveMember(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => orgService.removeMember(orgId, userId),
    onSuccess: (_data, userId) => {
      queryClient.setQueryData<Member[]>(membersQueryKey(orgId), (old) => old?.filter((m) => m.userId !== userId));
    },
  });
}

/** Leave the organization (remove my own membership). */
export function useLeaveOrganization(orgId: string, myUserId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => orgService.removeMember(orgId, myUserId),
    onSuccess: () => {
      if (getLastOrgId() === orgId) clearLastOrgId();
      queryClient.setQueryData<Organization[]>(ORGS_QUERY_KEY, (old) => old?.filter((o) => o.id !== orgId));
      queryClient.removeQueries({ queryKey: orgQueryKey(orgId) });
    },
  });
}
