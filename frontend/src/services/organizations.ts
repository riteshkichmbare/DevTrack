import { api } from './api';
import type {
  CreateOrganizationInput,
  Member,
  Organization,
  OrgRole,
  UpdateOrganizationInput,
} from '@/types/organization';

export async function listOrganizations(): Promise<Organization[]> {
  const data = await api<{ organizations: Organization[] }>('/organizations');
  return data.organizations;
}

export async function getOrganization(orgId: string): Promise<Organization> {
  const data = await api<{ organization: Organization }>(`/organizations/${encodeURIComponent(orgId)}`);
  return data.organization;
}

export async function createOrganization(input: CreateOrganizationInput): Promise<Organization> {
  const data = await api<{ organization: Organization }>('/organizations', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.organization;
}

export async function updateOrganization(orgId: string, input: UpdateOrganizationInput): Promise<Organization> {
  const data = await api<{ organization: Organization }>(`/organizations/${encodeURIComponent(orgId)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return data.organization;
}

export async function listMembers(orgId: string): Promise<Member[]> {
  const data = await api<{ members: Member[] }>(`/organizations/${encodeURIComponent(orgId)}/members`);
  return data.members;
}

export async function updateMemberRole(orgId: string, userId: string, role: OrgRole): Promise<Member> {
  const data = await api<{ member: Member }>(
    `/organizations/${encodeURIComponent(orgId)}/members/${encodeURIComponent(userId)}`,
    { method: 'PATCH', body: JSON.stringify({ role }) },
  );
  return data.member;
}

/** Removes a member, or leaves the organization when userId is the current user. */
export async function removeMember(orgId: string, userId: string): Promise<void> {
  await api(`/organizations/${encodeURIComponent(orgId)}/members/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
}
