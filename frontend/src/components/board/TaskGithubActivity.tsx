import { CircleCheck, CircleDot, ExternalLink, GitCommitHorizontal, GitMerge, GitPullRequestArrow, GitPullRequestClosed, GitPullRequestDraft, MessageSquareWarning } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { useTaskGithubActivity } from '@/hooks/useGithub';
import { getErrorMessage } from '@/lib/errors';
import { timeAgo } from '@/lib/tasks';
import { cn } from '@/lib/utils';
import type { TaskPullRequest } from '@/types/github';

const PR_STATE: Record<'open' | 'draft' | 'merged' | 'closed', { label: string; icon: typeof GitMerge; tone: string }> = {
  open: { label: 'Open', icon: GitPullRequestArrow, tone: 'bg-sky-500/12 text-sky-700 dark:text-sky-300' },
  draft: { label: 'Draft', icon: GitPullRequestDraft, tone: 'bg-muted text-muted-foreground' },
  merged: { label: 'Merged', icon: GitMerge, tone: 'bg-violet-500/12 text-violet-700 dark:text-violet-300' },
  closed: { label: 'Closed', icon: GitPullRequestClosed, tone: 'bg-rose-500/12 text-rose-700 dark:text-rose-300' },
};

function prState(pr: TaskPullRequest) {
  if (pr.state === 'open' && pr.draft) return PR_STATE.draft;
  return PR_STATE[pr.state];
}

/** Links that open GitHub in a new tab. */
function External({ href, className, children, label }: { href: string | null; className?: string; children: React.ReactNode; label?: string }) {
  if (!href) return <span className={className}>{children}</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cn('hover:underline', className)} aria-label={label}>
      {children}
    </a>
  );
}

/** The "GitHub" section of the task panel: pull requests and commits that mention the task key. */
export function TaskGithubActivity({ orgId, taskId, taskKey }: { orgId: string; taskId: string; taskKey: string }) {
  const { data, isLoading, error } = useTaskGithubActivity(orgId, taskId);
  const prs = data?.pullRequests ?? [];
  const commits = data?.commits ?? [];
  const empty = !isLoading && !error && prs.length === 0 && commits.length === 0;

  return (
    <section aria-labelledby="task-github-heading" className="flex flex-col gap-3">
      <h3 id="task-github-heading" className="flex items-center gap-2 text-sm font-medium">
        <GitPullRequestArrow className="size-4 text-muted-foreground" aria-hidden />
        GitHub
        {data && prs.length + commits.length > 0 && (
          <span className="rounded-full bg-muted px-1.5 text-xs font-normal text-muted-foreground tabular-nums">
            {prs.length + commits.length}
          </span>
        )}
      </h3>

      {isLoading && (
        <div className="flex flex-col gap-2" role="status" aria-label="Loading GitHub activity">
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-9 w-full rounded-xl" />
        </div>
      )}

      {error && <p className="text-sm text-muted-foreground">Could not load GitHub activity: {getErrorMessage(error)}</p>}

      {empty && (
        <p className="rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground">
          Nothing linked yet. Mention <span className="font-mono font-medium text-foreground">{taskKey}</span> in a pull request
          title, branch name or commit message and it shows up here.
        </p>
      )}

      {prs.length > 0 && (
        <ul className="stagger-in flex flex-col gap-2">
          {prs.map((pr) => {
            const state = prState(pr);
            const when = pr.updatedAt ?? pr.openedAt;
            return (
              <li key={pr.id} className="flex items-start gap-3 rounded-xl border bg-card px-3 py-2.5">
                <span className={cn('mt-0.5 grid size-7 shrink-0 place-items-center rounded-full', state.tone)} title={state.label}>
                  <state.icon className="size-3.5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <External href={pr.url} className="line-clamp-2 text-sm font-medium" label={`${pr.title} (opens GitHub)`}>
                    {pr.title || `Pull request #${pr.number}`}
                    {pr.url && <ExternalLink className="ml-1 inline size-3 align-baseline text-muted-foreground" aria-hidden />}
                  </External>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                    <span className="font-mono">
                      {pr.repository ? `${pr.repository.split('/').pop()}#${pr.number}` : `#${pr.number}`}
                    </span>
                    {pr.authorLogin && <span>· {pr.authorLogin}</span>}
                    {when && <span>· {timeAgo(when)}</span>}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', state.tone)}>{state.label}</span>
                  {pr.reviewDecision === 'approved' && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-sky-700 dark:text-sky-300">
                      <CircleCheck className="size-3" aria-hidden /> Approved
                    </span>
                  )}
                  {pr.reviewDecision === 'changes_requested' && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300">
                      <MessageSquareWarning className="size-3" aria-hidden /> Changes requested
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {commits.length > 0 && (
        <ol className="relative flex flex-col gap-0.5 border-l pl-4" aria-label="Commits">
          {commits.map((c) => (
            <li key={c.id} className="relative flex items-baseline gap-2 py-1 text-sm">
              <span className="absolute top-2.5 -left-[1.3rem] grid size-2.5 place-items-center rounded-full bg-card ring-2 ring-border" aria-hidden>
                <CircleDot className="size-2 text-muted-foreground" />
              </span>
              <External href={c.url} className="shrink-0 font-mono text-xs text-primary" label={`Commit ${c.shortSha} (opens GitHub)`}>
                {c.shortSha}
              </External>
              <span className="min-w-0 flex-1 truncate" title={c.message}>
                {c.message}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {c.authorLogin ?? c.authorName ?? ''}
                {c.committedAt ? ` · ${timeAgo(c.committedAt)}` : ''}
              </span>
            </li>
          ))}
        </ol>
      )}
      {commits.length > 0 && (
        <p className="-mt-1 flex items-center gap-1 text-xs text-muted-foreground">
          <GitCommitHorizontal className="size-3.5" aria-hidden /> {commits.length} {commits.length === 1 ? 'commit' : 'commits'} mention {taskKey}
        </p>
      )}
    </section>
  );
}
