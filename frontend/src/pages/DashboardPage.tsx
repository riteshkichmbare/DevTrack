import { Link } from 'react-router-dom';
import { AlarmClock, ChevronDown, CircleCheckBig, ListTodo, UserRoundCheck, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { useCurrentOrg } from '@/hooks/useCurrentOrg';
import { useTaskSummary } from '@/hooks/useTasks';
import { boardLink, type BoardView } from '@/lib/boardFilters';
import { getErrorMessage } from '@/lib/errors';
import { cn } from '@/lib/utils';
import type { TaskSummary, TaskSummaryCounts } from '@/types/task';

type CardDef = {
  metric: keyof TaskSummaryCounts;
  label: string;
  icon: LucideIcon;
  view: BoardView;
  mine?: boolean;
  /** Shown under the number when it is 0. */
  emptyText: string;
  alert?: boolean;
};

const CARDS: CardDef[] = [
  { metric: 'open', label: 'Open tasks', icon: ListTodo, view: 'open', emptyText: 'Nothing open right now' },
  { metric: 'overdue', label: 'Overdue', icon: AlarmClock, view: 'overdue', emptyText: 'Nothing overdue', alert: true },
  { metric: 'assignedToMe', label: 'Assigned to me', icon: UserRoundCheck, view: 'open', mine: true, emptyText: 'Nothing assigned to you' },
  { metric: 'completedThisWeek', label: 'Completed this week', icon: CircleCheckBig, view: 'done-week', emptyText: 'Nothing completed yet this week' },
];

export function DashboardPage() {
  const { user } = useAuth();
  const { org, orgId } = useCurrentOrg();
  const summary = useTaskSummary(orgId!);
  const firstName = user?.name.split(' ')[0];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{firstName ? `Hi, ${firstName}` : 'Dashboard'}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Here's what needs your attention{org ? ` in ${org.name}` : ''}.
        </p>
      </div>

      {summary.error ? (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="text-destructive">Could not load task numbers: {getErrorMessage(summary.error)}</span>
            <Button variant="outline" size="sm" onClick={() => void summary.refetch()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {CARDS.map((card) => (
            <SummaryCard key={card.metric} card={card} orgId={orgId!} summary={summary.data} />
          ))}
        </div>
      )}

      {summary.data && summary.data.byProject.length === 0 && (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span>Create a project to start tracking tasks.</span>
            <Button asChild size="sm">
              <Link to={`/app/o/${orgId}/projects`}>Go to projects</Link>
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/**
 * One number. It links to the board filtered to match: straight to the project when only one
 * has tasks for it, or through a short list of projects when several do.
 */
function SummaryCard({ card, orgId, summary }: { card: CardDef; orgId: string; summary: TaskSummary | undefined }) {
  const Icon = card.icon;
  const value = summary?.[card.metric];
  const projects = summary?.byProject.filter((p) => p[card.metric] > 0) ?? [];
  const highlight = card.alert && Boolean(value);

  const body = (
    <Card className={cn('h-full gap-2 transition-colors', projects.length > 0 && 'group-hover:bg-accent/60')}>
      <CardHeader>
        <CardTitle className="flex items-center justify-between text-sm font-medium text-muted-foreground">
          {card.label}
          <Icon className={cn('size-4', highlight && 'text-red-600 dark:text-red-400')} aria-hidden />
        </CardTitle>
      </CardHeader>
      <CardContent>
        {summary === undefined ? (
          <Skeleton className="h-8 w-12" />
        ) : (
          <>
            <p className={cn('text-3xl font-semibold tabular-nums', highlight && 'text-red-600 dark:text-red-400')}>{value}</p>
            <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
              {value === 0
                ? card.emptyText
                : projects.length === 1
                  ? `In ${projects[0]!.name}`
                  : `Across ${projects.length} projects`}
              {projects.length > 1 && <ChevronDown className="size-3" aria-hidden />}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );

  if (projects.length === 1) {
    const p = projects[0]!;
    return (
      <Link
        to={boardLink(orgId, p.projectId, card.view, card.mine)}
        className="group rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        aria-label={`${card.label}: ${value}. Open the ${p.name} board`}
      >
        {body}
      </Link>
    );
  }

  if (projects.length > 1) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          className="group rounded-xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          aria-label={`${card.label}: ${value}. Choose a project board`}
        >
          {body}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          <DropdownMenuLabel>{card.label} by project</DropdownMenuLabel>
          {projects.map((p) => (
            <DropdownMenuItem key={p.projectId} asChild>
              <Link to={boardLink(orgId, p.projectId, card.view, card.mine)}>
                <span className="font-mono text-xs text-muted-foreground">{p.key}</span>
                <span className="truncate">{p.name}</span>
                <span className="ml-auto tabular-nums text-muted-foreground">{p[card.metric]}</span>
              </Link>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return body;
}
