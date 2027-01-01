import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { formatCount } from '@/lib/format';
import { DashboardChartsSkeleton } from '@/components/PageSkeletons';
import {
  AlarmClock,
  ArrowRight,
  Check,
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
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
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
import type { Project } from '@/types/project';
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

/** Projects listed in a card's drop-down; the rest are one click away on the projects page. */
const MENU_PROJECTS = 8;
// The four numbers sit in one strip split by hairlines (gap-px over the border colour), not four cards.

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
  const projectHasTasks = project ? Boolean(summary.data?.byProject.some((p) => p.projectId === project.id)) : false;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[1.45rem] font-semibold">{firstName ? `Hi, ${firstName}` : 'Dashboard'}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {project
              ? `Here's how ${project.name} is doing.`
              : `Here's what needs your attention${org ? ` in ${org.name}` : ''}.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {project && (
            <Button asChild variant="ghost" size="sm">
              <Link to={boardPath(orgSlug, project.key)}>
                Open board <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          )}
          <ProjectPicker projects={projects.data} loading={projects.isLoading} picked={project} onChoose={choose} />
        </div>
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
        <div className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-4">
          {CARDS.map((card) => (
            <SummaryCard key={card.metric} card={card} orgSlug={orgSlug} summary={shown} />
          ))}
        </div>
      )}

      {summary.isLoading && <DashboardChartsSkeleton />}

      {project ? (
        summary.data &&
        (projectHasTasks ? (
          // key: a fresh chart set (and its entrance animation) per project
          <DashboardInsights key={project.id} orgId={orgId!} project={project} />
        ) : (
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <span>{project.name} has no tasks yet. Add one on its board to see charts here.</span>
              <Button asChild size="sm">
                <Link to={boardPath(orgSlug, project.key)}>Open board</Link>
              </Button>
            </CardContent>
          </Card>
        ))
      ) : (
        <>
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
        </>
      )}
    </div>
  );
}

/** Plain substring search on an item's keywords (name and key), so "P07" finds just P07. */
const matchKeywords = (_value: string, search: string, keywords?: string[]) =>
  keywords?.some((k) => k.toLowerCase().includes(search.trim().toLowerCase())) ? 1 : 0;

const ALL = '__all__';

/** Searchable drop-down that narrows the whole dashboard to one active project. */
function ProjectPicker({
  projects,
  loading,
  picked,
  onChoose,
}: {
  projects: Project[] | undefined;
  loading: boolean;
  picked: Project | undefined;
  onChoose: (key: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const byName = [...(projects ?? [])].sort((a, b) => a.name.localeCompare(b.name));

  const choose = (key: string | null) => {
    onChoose(key);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label="Show the dashboard for a project"
          disabled={loading}
          className="h-9 max-w-[16rem] gap-2 bg-card shadow-xs"
        >
          {picked ? (
            <FolderKanban className="size-4 text-primary" aria-hidden />
          ) : (
            <LayoutGrid className="size-4 text-muted-foreground" aria-hidden />
          )}
          <span className="truncate">{picked ? picked.name : 'All projects'}</span>
          {picked && <span className="font-mono text-[11px] text-muted-foreground">{picked.key}</span>}
          <ChevronsUpDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-0">
        <Command filter={matchKeywords}>
          <CommandInput placeholder="Search projects…" />
          <CommandList>
            <CommandEmpty>No project found.</CommandEmpty>
            <CommandGroup>
              <CommandItem value={ALL} keywords={['All projects']} onSelect={() => choose(null)}>
                <Check className={cn('size-4', picked ? 'opacity-0' : 'opacity-100')} />
                <LayoutGrid className="size-4 text-muted-foreground" aria-hidden />
                All projects
              </CommandItem>
            </CommandGroup>
            {byName.length > 0 && (
              <CommandGroup heading={`Projects (${formatCount(byName.length)})`}>
                {byName.map((p) => (
                  <CommandItem key={p.id} value={p.id} keywords={[p.name, p.key]} onSelect={() => choose(p.key)}>
                    <Check className={cn('size-4', picked?.id === p.id ? 'opacity-100' : 'opacity-0')} />
                    <span className="min-w-0 flex-1 truncate" title={p.name}>
                      {p.name}
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground">{p.key}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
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
        'flex h-full flex-col gap-2 bg-card px-4 py-3.5 transition-colors',
        projects.length > 0 && 'group-hover:bg-[color-mix(in_oklab,var(--foreground)_3%,var(--card))]',
      )}
    >
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Icon className={cn('size-3.5', highlight && 'text-destructive')} aria-hidden />
        {card.label}
      </p>
      <div>
        {summary === undefined ? (
          <Skeleton className="h-8 w-12" />
        ) : (
          <>
            <p className={cn('text-[1.85rem] leading-tight font-semibold tracking-[-0.03em] tabular-nums', highlight && 'text-destructive')}>
              <CountUp value={value ?? 0} />
            </p>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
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
        className="group outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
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
          className="group text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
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
