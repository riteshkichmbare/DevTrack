import { api } from './api';
import type { Organization } from '@/types/organization';
import type { CreateInvitationInput, Invitation, InvitationPreview } from '@/types/invitation';

const orgPath = (orgId: string) => `/organizations/${encodeURIComponent(orgId)}/invitations`;
const tokenPath = (token: string) => `/invitations/${encodeURIComponent(token)}`;

export async function listInvitations(orgId: string): Promise<Invitation[]> {
  const data = await api<{ invitations: Invitation[] }>(orgPath(orgId));
  return data.invitations;
}

export async function createInvitation(orgId: string, input: CreateInvitationInput): Promise<Invitation> {
  const data = await api<{ invitation: Invitation }>(orgPath(orgId), {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.invitation;
}

export async function revokeInvitation(orgId: string, invitationId: string): Promise<void> {
  await api(`${orgPath(orgId)}/${encodeURIComponent(invitationId)}`, { method: 'DELETE' });
}

export async function getInvitationPreview(token: string): Promise<InvitationPreview> {
  const data = await api<{ invitation: InvitationPreview }>(tokenPath(token));
  return data.invitation;
}

export async function acceptInvitation(token: string): Promise<Organization> {
  const data = await api<{ organization: Organization }>(`${tokenPath(token)}/accept`, { method: 'POST' });
  return data.organization;
}

export async function declineInvitation(token: string): Promise<void> {
  await api(`${tokenPath(token)}/decline`, { method: 'POST' });
}
