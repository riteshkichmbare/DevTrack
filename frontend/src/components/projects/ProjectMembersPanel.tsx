import { useState } from 'react';
import { Crown, Loader2, UserPlus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PersonAvatar } from '@/components/PersonAvatar';
import { useOrgMembers } from '@/hooks/useOrgMembers';
import { useProjectMembers } from '@/hooks/useProjects';
import { getErrorMessage } from '@/lib/errors';
import { ROLE_LABELS } from '@/lib/permissions';
import type { Project } from '@/types/project';

export function ProjectMembersPanel({ orgId, project }: { orgId: string; project: Project }) {
  const orgMembers = useOrgMembers(orgId);
  const { add, remove } = useProjectMembers(orgId, project.id);
  const [toAdd, setToAdd] = useState('');

  const editable = project.canManage && project.status === 'active';
  const onProject = new Set(project.members.map((m) => m.userId));
  const candidates = (orgMembers.data ?? []).filter((m) => !onProject.has(m.userId));
  const roleOf = new Map((orgMembers.data ?? []).map((m) => [m.userId, m.role]));

  const addMember = async () => {
    if (!toAdd) return;
    try {
      await add.mutateAsync(toAdd);
      setToAdd('');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const removeMember = async (userId: string, name: string) => {
    try {
      await remove.mutateAsync(userId);
      toast.success(`Removed ${name} from the project`);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Members</CardTitle>
        <CardDescription>
          {project.memberCount} {project.memberCount === 1 ? 'person works' : 'people work'} on this project.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {editable && (
          <div className="flex gap-2">
            <Select value={toAdd} onValueChange={setToAdd} disabled={candidates.length === 0}>
              <SelectTrigger className="flex-1" aria-label="Choose a member to add">
                <SelectValue placeholder={candidates.length ? 'Add someone from your organization…' : 'Everyone is already on this project'} />
              </SelectTrigger>
              <SelectContent>
                {candidates.map((m) => (
                  <SelectItem key={m.userId} value={m.userId}>
                    {m.name} · {ROLE_LABELS[m.role]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={addMember} disabled={!toAdd || add.isPending}>
              {add.isPending ? <Loader2 className="animate-spin" /> : <UserPlus />} Add
            </Button>
          </div>
        )}

        <ul className="flex flex-col divide-y">
          {project.members.map((m) => {
            const isLead = project.lead?.userId === m.userId;
            const role = roleOf.get(m.userId);
            return (
              <li key={m.userId} className="flex items-center gap-3 py-2.5">
                <PersonAvatar name={m.name} avatarUrl={m.avatarUrl} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate text-sm font-medium">
                    {m.name}
                    {isLead && (
                      <span className="inline-flex items-center gap-0.5 text-xs font-normal text-amber-600">
                        <Crown className="size-3" /> Lead
                      </span>
                    )}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {m.email}
                    {role && ` · ${ROLE_LABELS[role]}`}
                  </p>
                </div>
                {editable && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${m.name} from the project`}
                    disabled={remove.isPending}
                    onClick={() => removeMember(m.userId, m.name)}
                  >
                    <X />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
