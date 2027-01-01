import { GitPullRequest } from 'lucide-react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { activityActor, activitySentence } from '@/lib/activity';
import { timeAgo } from '@/lib/tasks';
import type { TaskActivity } from '@/types/task';

const dateTime = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

/** One quiet line in the task timeline: "Priya moved this from To Do to In Review · 2h ago". */
export function ActivityLine({ entry }: { entry: TaskActivity }) {
  const github = entry.type === 'github_linked' || entry.type === 'pr_merged';
  return (
    <li className="flex items-start gap-3 text-xs text-muted-foreground">
      <span className="flex w-6 shrink-0 justify-center pt-px">
        {entry.actor ? (
          <PersonAvatar name={entry.actor.name} avatarUrl={entry.actor.avatarUrl} size="sm" className="size-5" />
        ) : (
          <span className="grid size-5 place-items-center rounded-full bg-muted">
            <GitPullRequest className="size-3" aria-hidden />
          </span>
        )}
      </span>
      <p className="min-w-0 flex-1 pt-0.5 leading-relaxed break-words">
        <span className="font-medium text-foreground">{github && !entry.actor ? 'GitHub' : activityActor(entry)}</span>{' '}
        {activitySentence(entry)}
        <span aria-hidden> · </span>
        <time dateTime={entry.createdAt} title={dateTime.format(new Date(entry.createdAt))}>
          {timeAgo(entry.createdAt)}
        </time>
      </p>
    </li>
  );
}
