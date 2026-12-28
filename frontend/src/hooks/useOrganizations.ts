import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as orgService from '@/services/organizations';
import type { Organization, UpdateOrganizationInput } from '@/types/organization';

export const ORGS_QUERY_KEY = ['organizations'] as const;
export const orgQueryKey = (orgId: string) => ['organizations', orgId] as const;

/** All organizations the current user belongs to. */
export function useOrganizations() {
  return useQuery({ queryKey: ORGS_QUERY_KEY, queryFn: orgService.listOrganizations });
}

/** One organization (404 when the user is not a member). */
export function useOrganization(orgId: string | undefined) {
  return useQuery({
    queryKey: orgQueryKey(orgId ?? ''),
    queryFn: () => orgService.getOrganization(orgId!),
    enabled: Boolean(orgId),
    retry: false,
  });
}

export function useCreateOrganization() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: orgService.createOrganization,
    onSuccess: (org) => {
      queryClient.setQueryData(orgQueryKey(org.id), org);
      queryClient.setQueryData<Organization[]>(ORGS_QUERY_KEY, (old) => (old ? [...old, org] : [org]));
    },
  });
}

export function useUpdateOrganization(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateOrganizationInput) => orgService.updateOrganization(orgId, input),
    onSuccess: (org) => {
      queryClient.setQueryData(orgQueryKey(org.id), org);
      queryClient.setQueryData<Organization[]>(ORGS_QUERY_KEY, (old) =>
        old?.map((o) => (o.id === org.id ? org : o)),
      );
    },
  });
}
