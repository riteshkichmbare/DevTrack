import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Crown, Users } from 'lucide-react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { Project } from '@/types/project';
import type { Task } from '@/types/task';

type Props = {
  project: Project;
  tasks: Task[] | undefined;
  /** The person whose tasks the board is filtered to, if any. */
  activeAssignee: string | null;
  /** Filters the board to one person's tasks (or clears that filter with null). */
  onShowTasks: (userId: string | null) => void;
  overviewHref: string;
};

/**
 * The "N members" chip on the board. Clicking it lists the project's members (lead first) with
 * their open task counts; clicking a person filters the board to their tasks.
 */
export function ProjectMembersPopover({ project, tasks, activeAssignee, onShowTasks, overviewHref }: Props) {
  const [open, setOpen] = useState(false);

  const openByPerson = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of tasks ?? []) {
      if (t.status === 'completed' || !t.assignee) continue;
      counts.set(t.assignee.userId, (counts.get(t.assignee.userId) ?? 0) + 1);
    }
    return counts;
  }, [tasks]);

  const members = useMemo(() => {
    const leadId = project.lead?.userId;
    return [...project.members].sort(
      (a, b) => Number(b.userId === leadId) - Number(a.userId === leadId) || a.name.localeCompare(b.name),
    );
  }, [project]);

  const count = members.length;
  if (count === 0) return null;

  const pick = (userId: string) => {
    onShowTasks(activeAssignee === userId ? null : userId);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-expanded:border-primary/40 aria-expanded:text-foreground"
          aria-label={`${count} ${count === 1 ? 'member' : 'members'}: show who works on this project`}
        >
          <span className="flex -space-x-1" aria-hidden>
            {members.slice(0, 3).map((m) => (
              <PersonAvatar key={m.userId} name={m.name} avatarUrl={m.avatarUrl} size="sm" className="ring-2 ring-card" />
            ))}
          </span>
          {count > 3 ? null : <Users className="size-4" aria-hidden />}
          {count} {count === 1 ? 'member' : 'members'}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="border-b px-4 py-3">
          <p className="text-sm font-semibold">People on {project.name}</p>
          <p className="text-xs text-muted-foreground">Click someone to see only their tasks.</p>
        </div>
        <ul className="max-h-80 overflow-y-auto p-1.5">
          {members.map((m) => {
            const isLead = project.lead?.userId === m.userId;
            const openCount = openByPerson.get(m.userId) ?? 0;
            const active = activeAssignee === m.userId;
            return (
              <li key={m.userId}>
                <button
                  type="button"
                  onClick={() => pick(m.userId)}
                  aria-pressed={active}
                  className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none aria-pressed:bg-primary/10"
                >
                  <PersonAvatar name={m.name} avatarUrl={m.avatarUrl} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 truncate text-sm font-medium">
                      {m.name}
                      {isLead && (
                        <span className="inline-flex items-center gap-0.5 text-xs font-normal text-amber-600 dark:text-amber-400">
                          <Crown className="size-3" aria-hidden /> Lead
                        </span>
                      )}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">{m.email}</span>
                  </span>
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                    {openCount} open
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex items-center justify-between border-t px-4 py-2.5 text-sm">
          {activeAssignee ? (
            <button
              type="button"
              className="font-medium text-primary hover:underline"
              onClick={() => {
                onShowTasks(null);
                setOpen(false);
              }}
            >
              Show everyone's tasks
            </button>
          ) : (
            <span />
          )}
          <Link to={overviewHref} className="inline-flex items-center gap-0.5 font-medium text-muted-foreground hover:text-foreground">
            {project.canManage ? 'Manage members' : 'Project overview'} <ChevronRight className="size-4" aria-hidden />
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
