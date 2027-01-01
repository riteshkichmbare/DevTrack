import { useState } from 'react';
import { Briefcase, CalendarDays, Code2, Crown, Mail, Megaphone, Search, UserMinus, UserPlus, UsersRound, type LucideIcon } from 'lucide-react';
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
import { cn } from '@/lib/utils';
import { solidTone } from '@/lib/colors';
import { getErrorMessage } from '@/lib/errors';
import type { Member, OrgRole } from '@/types/organization';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

/** Cards rendered at a time, and the roles in the order the filters show them. */
const PAGE_SIZE = 50;
const ROLES: OrgRole[] = ['owner', 'admin', 'project_manager', 'developer'];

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
  const [roleFilter, setRoleFilter] = useState<OrgRole | 'all'>('all');

  if (!org) return null; // OrgRoute shows loading and errors

  // Big organizations: search by name, email or role, and render a page of rows at a time.
  const q = search.trim().toLowerCase();
  const matching = (members ?? []).filter(
    (m) =>
      (roleFilter === 'all' || m.role === roleFilter) &&
      (!q || [m.name, m.email, ROLE_LABELS[m.role]].some((text) => text.toLowerCase().includes(q))),
  );
  const roleCount = (role: OrgRole) => (members ?? []).filter((m) => m.role === role).length;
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

  const filters: { id: OrgRole | 'all'; label: string; count: number }[] = [
    { id: 'all', label: 'Everyone', count: members?.length ?? 0 },
    ...ROLES.map((role) => ({ id: role, label: ROLE_LABELS[role], count: roleCount(role) })),
  ];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      {/* Banner: the team at a glance, with the main actions. */}
      <section className="org-hero relative overflow-hidden rounded-xl border bg-card p-5 shadow-card sm:p-6">
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
                <UsersRound className="size-7" aria-hidden />
              </span>
              <div>
                <h1 className="text-[1.45rem] font-semibold">Team Members</h1>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {members
                    ? `${members.length} ${members.length === 1 ? 'person' : 'people'} in ${org.name}.`
                    : `People in ${org.name}.`}
                  {!canManage && ' Only owners and admins can invite people or change roles.'}
                </p>
              </div>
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
          <div className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-4">
            <RoleStat icon={UsersRound} label="Total members" value={members?.length} />
            <RoleStat icon={Crown} label="Owners and admins" value={members ? roleCount('owner') + roleCount('admin') : undefined} />
            <RoleStat icon={Briefcase} label="Project managers" value={members ? roleCount('project_manager') : undefined} />
            <RoleStat icon={Code2} label="Developers" value={members ? roleCount('developer') : undefined} />
          </div>
        </div>
      </section>

      {/* Toolbar: search and role filters. */}
      <Card className="py-3">
        <CardContent className="flex flex-col gap-3 px-3 sm:px-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setLimit(PAGE_SIZE);
              }}
              placeholder="Search by name, email or role"
              aria-label="Search team members"
              className="pl-8"
            />
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by role">
            {filters.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={roleFilter === f.id}
                onClick={() => {
                  setRoleFilter(f.id);
                  setLimit(PAGE_SIZE);
                }}
                className={cn(
                  'flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                  roleFilter === f.id
                    ? 'border-primary/40 bg-primary-soft text-primary'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {f.label}
                <span className="tabular-nums opacity-70">{f.count}</span>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {isLoading ? (
        <Card className="px-6">
          <MemberRowsSkeleton rows={5} />
        </Card>
      ) : error ? (
        <Card className="p-6">
          <FormError message={getErrorMessage(error)} />
        </Card>
      ) : (
        <>
          <ul className="stagger-in grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {visible.map((member) => {
              const isMe = member.userId === user?.id;
              const editable = canEditMember(myRole, member.role);
              return (
                <li
                  key={member.userId}
                  className={cn(
                    'flex flex-col gap-4 rounded-xl border bg-card p-4 shadow-card transition-[border-color,box-shadow] hover:border-primary/30 hover:shadow-md',
                    isMe && 'border-primary/30',
                  )}
                >
                  <div className="flex items-start gap-3">
                    <Avatar className="size-11">
                      {member.avatarUrl && <AvatarImage src={member.avatarUrl} alt="" />}
                      <AvatarFallback className={cn('font-semibold text-white', solidTone(member.userId))}>
                        {initials(member.name)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 font-medium">
                        <span className="truncate">{member.name}</span>
                        {isMe && <Badge variant="outline">You</Badge>}
                      </p>
                      <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                        <Mail className="size-3.5 shrink-0" aria-hidden />
                        <span className="truncate">{member.email}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/60 px-3 py-2 text-sm">
                    <span className="text-xs text-muted-foreground">Role</span>
                    {editable ? (
                      <Select
                        value={member.role}
                        onValueChange={(role) => onRoleSelect(member, role as OrgRole)}
                        disabled={updateRole.isPending}
                      >
                        <SelectTrigger size="sm" aria-label={`Role of ${member.name}`} className="bg-card">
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
                  </div>

                  <div className="mt-auto flex items-center justify-between gap-3 border-t pt-3 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <CalendarDays className="size-3.5" aria-hidden />
                      Joined {dateFormat.format(new Date(member.joinedAt))}
                    </span>
                    {canManage && editable && !isMe && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-muted-foreground hover:text-destructive"
                        onClick={() => setToRemove(member)}
                      >
                        <UserMinus />
                        Remove
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {matching.length === 0 && (
            <Card className="p-8 text-center text-sm text-muted-foreground">
              {q ? `No one matches “${search.trim()}”.` : 'No one has this role yet.'}
            </Card>
          )}
          {matching.length > visible.length && (
            <div className="flex items-center justify-center gap-3 text-sm text-muted-foreground">
              <span>
                Showing {visible.length} of {matching.length}
              </span>
              <Button variant="outline" size="sm" onClick={() => setLimit((n) => n + PAGE_SIZE)}>
                Show {Math.min(PAGE_SIZE, matching.length - visible.length)} more
              </Button>
            </div>
          )}
        </>
      )}

      {canManage && <PendingInvitations orgId={org.id} />}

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

function RoleStat({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: number | undefined }) {
  return (
    <div className="rounded-lg border bg-background/70 p-3 backdrop-blur-sm">
      <Icon className="size-4 text-primary" aria-hidden />
      <span className="mt-2 block text-lg leading-tight font-semibold tabular-nums">{value ?? '–'}</span>
      <span className="block truncate text-xs text-muted-foreground">{label}</span>
    </div>
  );
}
