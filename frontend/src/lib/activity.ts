import { pointsLabel } from '@/lib/tasks';
import type { TaskActivity } from '@/types/task';

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const dayOf = (value: string) => day.format(new Date(`${value}T00:00:00`));
const quoted = (text: string | null) => `"${text ?? ''}"`;

/** What happened, after the actor's name: "moved this from To Do to In Progress". */
export function activitySentence(a: TaskActivity): string {
  switch (a.type) {
    case 'created':
      return 'created this task';
    case 'status':
      return `moved this from ${a.from} to ${a.to}`;
    case 'assignee':
      if (!a.to) return `unassigned ${a.from ?? 'this'}`;
      return a.from ? `reassigned this from ${a.from} to ${a.to}` : `assigned this to ${a.to}`;
    case 'priority':
      return `set priority to ${a.to}`;
    case 'due_date':
      return a.to ? `set the due date to ${dayOf(a.to)}` : 'removed the due date';
    case 'title':
      return `renamed this from ${quoted(a.from)} to ${quoted(a.to)}`;
    case 'labels':
      return a.to ? `changed the labels to ${a.to}` : 'removed the labels';
    case 'description':
      return 'edited the description';
    case 'github_linked':
      return `linked ${a.to}`;
    case 'pr_merged':
      return `${a.to} was merged`;
    case 'checklist_done':
      return `completed ${quoted(a.to)}`;
    case 'points':
      if (!a.to) return 'cleared the estimate';
      return a.from ? `changed the estimate from ${pointsLabel(Number(a.from))} to ${pointsLabel(Number(a.to))}` : `set the estimate to ${pointsLabel(Number(a.to))}`;
  }
}

/** Who did it: a person's name, or GitHub. */
export function activityActor(a: TaskActivity): string {
  return a.actor?.name ?? 'GitHub';
}
