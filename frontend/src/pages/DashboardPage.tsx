import { Link, useSearchParams } from 'react-router-dom';
import { formatCount } from '@/lib/format';
import { DashboardChartsSkeleton } from '@/components/PageSkeletons';
import {
  AlarmClock,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  CircleCheckBig,
  FolderKanban,
  LayoutGrid,
  ListTodo,
  UserRoundCheck,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/PageHeader';
import { ProjectCombobox } from '@/components/ProjectCombobox';
import { DashboardInsights } from '@/components/charts/DashboardInsights';
import { useAuth } from '@/hooks/useAuth';
import { useCurrentOrg } from '@/hooks/useCurrentOrg';
import { useProjects } from '@/hooks/useProjects';
import { useTaskSummary } from '@/hooks/useTasks';
import { CountUp } from '@/components/CountUp';
import { boardPath, orgPath } from '@/lib/paths';
import { boardLink, type BoardView } from '@/lib/boardFilters';
import { getErrorMessage } from '@/lib/errors';
import { cn } from '@/lib/utils';
import type { TaskSummary, TaskSummaryCounts } from '@/types/task';

type CardDef = {
  metric: keyof TaskSummaryCounts;
  label: string;
  icon: LucideIcon;
  /** The icon chip's tint. */
  tone: string;
  view: BoardView;
  mine?: boolean;
  /** Shown under the number when it is 0. */
  emptyText: string;
  alert?: boolean;
};

const CARDS: CardDef[] = [
  { metric: 'open', label: 'Open tasks', icon: ListTodo, tone: 'bg-sky-500/10 text-sky-600 dark:text-sky-400', view: 'open', emptyText: 'Nothing open right now' },
  { metric: 'overdue', label: 'Overdue', icon: AlarmClock, tone: 'bg-rose-500/10 text-rose-600 dark:text-rose-400', view: 'overdue', emptyText: 'Nothing overdue', alert: true },
  { metric: 'assignedToMe', label: 'Assigned to me', icon: UserRoundCheck, tone: 'bg-violet-500/10 text-violet-600 dark:text-violet-400', view: 'open', mine: true, emptyText: 'Nothing assigned to you' },
  { metric: 'completedThisWeek', label: 'Completed this week', icon: CircleCheckBig, tone: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400', view: 'done-week', emptyText: 'Nothing completed yet this week' },
];

const todayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

function greeting(hour: number) {
  if (hour < 5) return 'Working late';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/** Projects listed in a card's drop-down; the rest are one click away on the projects page. */
const MENU_PROJECTS = 8;

/** The dashboard's project filter lives in the URL (?project=KEY), so it survives reloads and can be shared. */
const PROJECT_PARAM = 'project';

const ZERO: TaskSummaryCounts = { open: 0, overdue: 0, assignedToMe: 0, completedThisWeek: 0 };

export function DashboardPage() {
  const { user } = useAuth();
  const { org, orgId, orgSlug } = useCurrentOrg();
  const summary = useTaskSummary(orgId!);
  const projects = useProjects(orgId!, { status: 'active', mine: false });
  const [params, setParams] = useSearchParams();
  const firstName = user?.name.split(' ')[0];

  // A key for a project that was archived, deleted or never existed falls back to all projects.
  const pickedKey = params.get(PROJECT_PARAM)?.toUpperCase() ?? null;
  const project = pickedKey ? projects.data?.find((p) => p.key === pickedKey) : undefined;

  const choose = (key: string | null) => {
    const next = new URLSearchParams(params);
    if (key) next.set(PROJECT_PARAM, key);
    else next.delete(PROJECT_PARAM);
    setParams(next, { replace: true });
  };

  // With a project picked, the four numbers are that project's row of the summary.
  let shown: TaskSummary | undefined = summary.data;
  if (summary.data && project) {
    const row = summary.data.byProject.find((p) => p.projectId === project.id);
    shown = row ? { ...row, byProject: [row] } : { ...ZERO, byProject: [] };
  }
  const hasProjects = Boolean(summary.data && summary.data.byProject.length > 0);

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 sm:gap-8">
      <PageHeader
        eyebrow={<time dateTime={new Date().toISOString().slice(0, 10)}>{todayFormat.format(new Date())}</time>}
        title={firstName ? `${greeting(new Date().getHours())}, ${firstName}` : 'Dashboard'}
        description={
          project ? (
            <>
              Here's how <span className="text-foreground">{project.name}</span> is doing.
            </>
          ) : (
            <>Here's what needs your attention{org ? <> in <span className="text-foreground">{org.name}</span></> : ''}.</>
          )
        }
        actions={
          <>
            {project && (
              <Button asChild variant="ghost" size="sm">
                <Link to={boardPath(orgSlug, project.key)}>
                  Open board <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            )}
            <ProjectCombobox
              projects={projects.data ?? []}
              pickedId={project?.id ?? null}
              allLabel="All projects"
              allIcon={<LayoutGrid className="size-4 text-muted-foreground" aria-hidden />}
              onChoose={(id) => choose(projects.data?.find((p) => p.id === id)?.key ?? null)}
              trigger={
                <Button
                  variant="outline"
                  role="combobox"
                  aria-label="Show the dashboard for a project"
                  disabled={projects.isLoading}
                  className="h-9 max-w-[16rem] gap-2 bg-card shadow-xs"
                >
                  {project ? (
                    <FolderKanban className="size-4 text-primary" aria-hidden />
                  ) : (
                    <LayoutGrid className="size-4 text-muted-foreground" aria-hidden />
                  )}
                  <span className="truncate">{project ? project.name : 'All projects'}</span>
                  {project && <span className="font-mono text-[11px] text-muted-foreground">{project.key}</span>}
                  <ChevronsUpDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                </Button>
              }
            />
          </>
        }
      />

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
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
          {CARDS.map((card) => (
            <SummaryCard key={card.metric} card={card} orgSlug={orgSlug} summary={shown} />
          ))}
        </div>
      )}

      {summary.isLoading ? (
        <DashboardChartsSkeleton />
      ) : project || hasProjects ? (
        // key: a fresh chart set (and its entrance animation) per project
        <DashboardInsights key={project?.id ?? 'all'} orgId={orgId!} project={project} />
      ) : (
        summary.data && (
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <span>Create a project to start tracking tasks.</span>
              <Button asChild size="sm">
                <Link to={orgPath(orgSlug, 'projects')}>Go to projects</Link>
              </Button>
            </CardContent>
          </Card>
        )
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
    <div
      className={cn(
        'relative flex h-full flex-col gap-4 overflow-hidden rounded-xl border bg-card p-4 shadow-card transition-[border-color,background-color] duration-200 sm:p-5',
        projects.length > 0 && 'group-hover:border-foreground/15 group-hover:bg-[color-mix(in_oklab,var(--foreground)_2%,var(--card))]',
        highlight && 'border-rose-500/25 bg-[color-mix(in_oklab,#f43f5e_5%,var(--card))]',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-muted-foreground">{card.label}</p>
        <span className={cn('grid size-7 shrink-0 place-items-center rounded-md', card.tone)}>
          <Icon className="size-3.5" aria-hidden />
        </span>
      </div>
      <div className="mt-auto">
        {summary === undefined ? (
          <Skeleton className="h-9 w-14" />
        ) : (
          <>
            <p className={cn('text-[2.1rem] leading-none font-semibold tracking-[-0.04em] tabular-nums sm:text-[2.4rem]', highlight && 'text-rose-600 dark:text-rose-400')}>
              <CountUp value={value ?? 0} />
            </p>
            <p className="mt-2 flex items-center gap-1 truncate text-xs text-muted-foreground">
              {value === 0
                ? card.emptyText
                : projects.length === 1
                  ? `In ${projects[0]!.name}`
                  : `Across ${formatCount(projects.length)} projects`}
              {projects.length > 1 && <ChevronDown className="size-3" aria-hidden />}
            </p>
          </>
        )}
      </div>
    </div>
  );

  if (projects.length === 1) {
    const p = projects[0]!;
    return (
      <Link
        to={boardLink(orgSlug, p.key, card.view, card.mine)}
        className="group rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          className="group rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
