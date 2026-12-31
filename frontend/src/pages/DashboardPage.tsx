import { Link } from 'react-router-dom';
import { formatCount } from '@/lib/format';
import { DashboardChartsSkeleton } from '@/components/PageSkeletons';
import { AlarmClock, ChevronDown, ChevronRight, CircleCheckBig, ListTodo, UserRoundCheck, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { DashboardInsights } from '@/components/charts/DashboardInsights';
import { useAuth } from '@/hooks/useAuth';
import { useCurrentOrg } from '@/hooks/useCurrentOrg';
import { useTaskSummary } from '@/hooks/useTasks';
import { CountUp } from '@/components/CountUp';
import { orgPath } from '@/lib/paths';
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
  /** Icon chip colours. */
  tone: string;
};

const CARDS: CardDef[] = [
  { metric: 'open', label: 'Open tasks', icon: ListTodo, view: 'open', emptyText: 'Nothing open right now', tone: 'bg-primary-soft text-primary' },
  { metric: 'overdue', label: 'Overdue', icon: AlarmClock, view: 'overdue', emptyText: 'Nothing overdue', alert: true, tone: 'bg-rose-50 text-rose-600 dark:bg-rose-400/10 dark:text-rose-300' },
  { metric: 'assignedToMe', label: 'Assigned to me', icon: UserRoundCheck, view: 'open', mine: true, emptyText: 'Nothing assigned to you', tone: 'bg-amber-50 text-amber-600 dark:bg-amber-400/10 dark:text-amber-300' },
  { metric: 'completedThisWeek', label: 'Completed this week', icon: CircleCheckBig, view: 'done-week', emptyText: 'Nothing completed yet this week', tone: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-400/10 dark:text-emerald-300' },
];

/** Projects listed in a card's drop-down; the rest are one click away on the projects page. */
const MENU_PROJECTS = 8;

export function DashboardPage() {
  const { user } = useAuth();
  const { org, orgId, orgSlug } = useCurrentOrg();
  const summary = useTaskSummary(orgId!);
  const firstName = user?.name.split(' ')[0];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-bold md:text-4xl">{firstName ? `Hi, ${firstName}` : 'Dashboard'}</h1>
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
        <div className="stagger-in grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {CARDS.map((card) => (
            <SummaryCard key={card.metric} card={card} orgSlug={orgSlug} summary={summary.data} />
          ))}
        </div>
      )}

      {summary.isLoading && <DashboardChartsSkeleton />}
      {summary.data && summary.data.byProject.length > 0 && <DashboardInsights orgId={orgId!} />}

      {summary.data && summary.data.byProject.length === 0 && (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span>Create a project to start tracking tasks.</span>
            <Button asChild size="sm">
              <Link to={orgPath(orgSlug, 'projects')}>Go to projects</Link>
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
function SummaryCard({ card, orgSlug, summary }: { card: CardDef; orgSlug: string; summary: TaskSummary | undefined }) {
  const Icon = card.icon;
  const value = summary?.[card.metric];
  // Most first, so a big organization sees what matters at the top of the list.
  const projects = (summary?.byProject.filter((p) => p[card.metric] > 0) ?? []).sort(
    (a, b) => b[card.metric] - a[card.metric] || a.name.localeCompare(b.name),
  );
  const highlight = card.alert && Boolean(value);

  const body = (
    <Card className={cn('h-full gap-3', projects.length > 0 && 'lift group-hover:ring-primary/30')}>
      <CardHeader>
        <CardTitle className="flex items-center justify-between text-sm font-medium text-muted-foreground">
          {card.label}
          <span className={cn('grid size-9 place-items-center rounded-xl', card.tone)}>
            <Icon className="size-[1.1rem]" aria-hidden />
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {summary === undefined ? (
          <Skeleton className="h-8 w-12" />
        ) : (
          <>
            <p className={cn('text-4xl font-bold tabular-nums', highlight && 'text-rose-600 dark:text-rose-400')}>
              <CountUp value={value ?? 0} />
            </p>
            <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
              {value === 0
                ? card.emptyText
                : projects.length === 1
                  ? `In ${projects[0]!.name}`
                  : `Across ${formatCount(projects.length)} projects`}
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
        to={boardLink(orgSlug, p.key, card.view, card.mine)}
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
          {projects.slice(0, MENU_PROJECTS).map((p) => (
            <DropdownMenuItem key={p.projectId} asChild>
              <Link to={boardLink(orgSlug, p.key, card.view, card.mine)}>
                <span className="font-mono text-xs text-muted-foreground">{p.key}</span>
                <span className="truncate">{p.name}</span>
                <span className="ml-auto tabular-nums text-muted-foreground">{formatCount(p[card.metric])}</span>
              </Link>
            </DropdownMenuItem>
          ))}
          {projects.length > MENU_PROJECTS && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link to={orgPath(orgSlug, 'projects')} className="text-muted-foreground">
                  {formatCount(projects.length - MENU_PROJECTS)} more. See all projects
                  <ChevronRight className="ml-auto size-4" aria-hidden />
                </Link>
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return body;
}
