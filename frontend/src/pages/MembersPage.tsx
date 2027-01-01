import { useState } from 'react';
import { Megaphone, Search, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MemberRowsSkeleton } from '@/components/PageSkeletons';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { FormError } from '@/components/FormError';
import { InviteMemberDialog } from '@/components/InviteMemberDialog';
import { PendingInvitations } from '@/components/PendingInvitations';
import { SendAnnouncementDialog } from '@/components/SendAnnouncementDialog';
import { useAuth } from '@/hooks/useAuth';
import { useCurrentOrg } from '@/hooks/useCurrentOrg';
import { useMembers, useRemoveMember, useUpdateMemberRole } from '@/hooks/useMembers';
import { assignableRoles, canEditMember, canManageMembers, ROLE_LABELS } from '@/lib/permissions';
import { initials } from '@/lib/initials';
import { getErrorMessage } from '@/lib/errors';
import type { Member, OrgRole } from '@/types/organization';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

/** Rows rendered at a time, and the member count from which the search box shows. */
const PAGE_SIZE = 50;
const SEARCH_FROM = 8;

/** A role change waiting for confirmation (only asked when changing your own role). */
type PendingRoleChange = { member: Member; role: OrgRole };

export function MembersPage() {
  const { org, orgId } = useCurrentOrg();
  const { user } = useAuth();
  const { data: members, isLoading, error } = useMembers(orgId);
  const updateRole = useUpdateMemberRole(orgId!);
  const removeMember = useRemoveMember(orgId!);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [announceOpen, setAnnounceOpen] = useState(false);
  const [toRemove, setToRemove] = useState<Member | null>(null);
  const [selfRoleChange, setSelfRoleChange] = useState<PendingRoleChange | null>(null);
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);

  if (!org) return null; // OrgRoute shows loading and errors

  // Big organizations: search by name, email or role, and render a page of rows at a time.
  const q = search.trim().toLowerCase();
  const matching = q
    ? (members ?? []).filter((m) =>
        [m.name, m.email, ROLE_LABELS[m.role]].some((text) => text.toLowerCase().includes(q)),
      )
    : (members ?? []);
  const visible = matching.slice(0, limit);

  const myRole = org.role;
  const canManage = canManageMembers(myRole);

  const changeRole = async (member: Member, role: OrgRole) => {
    const updated = await updateRole.mutateAsync({ userId: member.userId, role });
    toast.success(`${updated.name} is now ${ROLE_LABELS[updated.role]}`);
  };

  const onRoleSelect = (member: Member, role: OrgRole) => {
    if (role === member.role) return;
    if (member.userId === user?.id) {
      setSelfRoleChange({ member, role }); // changing your own role may take away your rights: ask first
      return;
    }
    changeRole(member, role).catch((err: unknown) => toast.error(getErrorMessage(err)));
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[1.45rem] font-semibold">Members</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {members ? `${members.length} ${members.length === 1 ? 'person' : 'people'} in ${org.name}.` : `People in ${org.name}.`}
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setAnnounceOpen(true)}>
              <Megaphone />
              Send announcement
            </Button>
            <Button onClick={() => setInviteOpen(true)}>
              <UserPlus />
              Invite people
            </Button>
          </div>
        )}
      </div>

      {members && members.length > SEARCH_FROM && (
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setLimit(PAGE_SIZE);
            }}
            placeholder="Search by name, email or role"
            aria-label="Search members"
            className="pl-8"
          />
        </div>
      )}

      <Card className="py-0">
        <CardContent className="p-0">
          {isLoading ? (
            <div className="px-6">
              <MemberRowsSkeleton rows={5} />
            </div>
          ) : error ? (
            <div className="p-6">
              <FormError message={getErrorMessage(error)} />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b text-left text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-6 py-3 font-medium">Member</th>
                    <th scope="col" className="px-4 py-3 font-medium">Role</th>
                    <th scope="col" className="px-4 py-3 font-medium">Joined</th>
                    {canManage && (
                      <th scope="col" className="px-6 py-3 text-right font-medium">
                        <span className="sr-only">Actions</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="stagger-in divide-y">
                  {visible.map((member) => {
                    const isMe = member.userId === user?.id;
                    const editable = canEditMember(myRole, member.role);
                    return (
                      <tr key={member.userId}>
                        <td className="px-6 py-3">
                          <div className="flex items-center gap-3">
                            <Avatar>
                              {member.avatarUrl && <AvatarImage src={member.avatarUrl} alt="" />}
                              <AvatarFallback>{initials(member.name)}</AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <p className="flex items-center gap-2 font-medium">
                                <span className="truncate">{member.name}</span>
                                {isMe && <Badge variant="outline">You</Badge>}
                              </p>
                              <p className="truncate text-xs text-muted-foreground">{member.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {editable ? (
                            <Select
                              value={member.role}
                              onValueChange={(role) => onRoleSelect(member, role as OrgRole)}
                              disabled={updateRole.isPending}
                            >
                              <SelectTrigger size="sm" aria-label={`Role of ${member.name}`}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {assignableRoles(myRole).map((role) => (
                                  <SelectItem key={role} value={role}>
                                    {ROLE_LABELS[role]}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <Badge variant="secondary">{ROLE_LABELS[member.role]}</Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                          {dateFormat.format(new Date(member.joinedAt))}
                        </td>
                        {canManage && (
                          <td className="px-6 py-3 text-right">
                            {editable && !isMe && (
                              <Button variant="ghost" size="sm" onClick={() => setToRemove(member)}>
                                Remove
                              </Button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {q && matching.length === 0 && (
                <p className="px-6 py-8 text-center text-sm text-muted-foreground">No one matches “{search.trim()}”.</p>
              )}
              {matching.length > visible.length && (
                <div className="flex items-center justify-between gap-3 border-t px-6 py-3 text-sm text-muted-foreground">
                  <span>
                    Showing {visible.length} of {matching.length}
                  </span>
                  <Button variant="outline" size="sm" onClick={() => setLimit((n) => n + PAGE_SIZE)}>
                    Show {Math.min(PAGE_SIZE, matching.length - visible.length)} more
                  </Button>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {canManage && <PendingInvitations orgId={org.id} />}

      {!canManage && (
        <p className="text-sm text-muted-foreground">Only owners and admins can invite people or change roles.</p>
      )}

      <InviteMemberDialog orgId={org.id} orgName={org.name} open={inviteOpen} onOpenChange={setInviteOpen} />
      <SendAnnouncementDialog orgId={org.id} audience={org.name} open={announceOpen} onOpenChange={setAnnounceOpen} />

      <ConfirmDialog
        open={Boolean(toRemove)}
        onOpenChange={(open) => !open && setToRemove(null)}
        title={`Remove ${toRemove?.name ?? 'member'}?`}
        description={`They will lose access to ${org.name} and its projects. You can invite them again later.`}
        confirmLabel="Remove"
        pendingLabel="Removing…"
        destructive
        onConfirm={async () => {
          if (!toRemove) return;
          await removeMember.mutateAsync(toRemove.userId);
          toast.success(`${toRemove.name} was removed from ${org.name}`);
        }}
      />

      <ConfirmDialog
        open={Boolean(selfRoleChange)}
        onOpenChange={(open) => !open && setSelfRoleChange(null)}
        title="Change your own role?"
        description={
          selfRoleChange
            ? `You will become ${ROLE_LABELS[selfRoleChange.role]}. You may lose the right to manage members and settings, and only someone else can give it back.`
            : ''
        }
        confirmLabel="Change my role"
        pendingLabel="Changing…"
        onConfirm={async () => {
          if (selfRoleChange) await changeRole(selfRoleChange.member, selfRoleChange.role);
        }}
      />
    </div>
  );
}
