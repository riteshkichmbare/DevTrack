import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as invitationService from '@/services/invitations';
import { ApiRequestError } from '@/services/api';
import { ORGS_QUERY_KEY, orgQueryKey } from './useOrganizations';
import { AUTH_QUERY_KEY } from './useAuth';
import type { Organization } from '@/types/organization';
import type { CreateInvitationInput, Invitation } from '@/types/invitation';

export const invitationsQueryKey = (orgId: string) => ['organizations', orgId, 'invitations'] as const;

/** Pending invitations (owners and admins only: pass enabled=false for other roles). */
export function useInvitations(orgId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: invitationsQueryKey(orgId ?? ''),
    queryFn: () => invitationService.listInvitations(orgId!),
    enabled: Boolean(orgId) && enabled,
  });
}

export function useCreateInvitation(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateInvitationInput) => invitationService.createInvitation(orgId, input),
    onSuccess: (invitation) => {
      // Sending again to the same email replaces the earlier invitation.
      queryClient.setQueryData<Invitation[]>(invitationsQueryKey(orgId), (old) => [
        invitation,
        ...(old ?? []).filter((i) => i.email !== invitation.email),
      ]);
    },
  });
}

export function useRevokeInvitation(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (invitationId: string) => invitationService.revokeInvitation(orgId, invitationId),
    onSuccess: (_data, invitationId) => {
      queryClient.setQueryData<Invitation[]>(invitationsQueryKey(orgId), (old) =>
        old?.filter((i) => i.id !== invitationId),
      );
    },
  });
}

/** The invitation behind an emailed link. Expired or used links are errors (410), not retried. */
export function useInvitationPreview(token: string | undefined) {
  return useQuery({
    queryKey: ['invitation', token],
    queryFn: () => invitationService.getInvitationPreview(token!),
    enabled: Boolean(token),
    retry: (count, error) => !(error instanceof ApiRequestError && error.status < 500) && count < 2,
  });
}

export function useAcceptInvitation(token: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => invitationService.acceptInvitation(token),
    onSuccess: (org) => {
      queryClient.setQueryData(orgQueryKey(org.id), org);
      queryClient.setQueryData<Organization[]>(ORGS_QUERY_KEY, (old) =>
        old ? [...old.filter((o) => o.id !== org.id), org] : old,
      );
      void queryClient.invalidateQueries({ queryKey: ORGS_QUERY_KEY, exact: true });
      void queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY }); // lastOrganizationId changed
    },
  });
}

export function useDeclineInvitation(token: string) {
  return useMutation({ mutationFn: () => invitationService.declineInvitation(token) });
}
