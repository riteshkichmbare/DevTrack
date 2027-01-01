import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronsUpDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ProjectCombobox } from '@/components/ProjectCombobox';
import { useCurrentOrg } from '@/hooks/useCurrentOrg';
import { formatCount } from '@/lib/format';
import { projectPath } from '@/lib/paths';
import { toneColor } from '@/lib/colors';
import type { TaskInsights } from '@/types/task';
import { Gauge, RadialRings } from './Charts';
import { percent } from './ChartTooltip';
import { ChartCard } from './DashboardInsights';

type ProjectRow = TaskInsights['projectCompletion'][number];

const MAX_RINGS = 5;
const TOP = 'top'; // the picker's "Biggest 5" choice

/** The picked project is remembered per organization, in this browser only. */
const storageKey = (orgId: string) => `devtrack:progressProject:${orgId}`;

function readPick(orgId: string): string {
  try {
    return localStorage.getItem(storageKey(orgId)) ?? TOP;
  } catch {
    return TOP;
  }
}

function savePick(orgId: string, pick: string) {
  try {
    if (pick === TOP) localStorage.removeItem(storageKey(orgId));
    else localStorage.setItem(storageKey(orgId), pick);
  } catch {
    // storage blocked: the pick just lasts until the page reloads
  }
}

/**
 * "Project progress" on the dashboard: rings for the biggest projects, or one project's gauge
 * when the user picks it from the searchable menu.
 */
export function ProjectProgressCard({ orgId, projects }: { orgId: string; projects: ProjectRow[] }) {
  const { orgSlug } = useCurrentOrg();
  const [pick, setPick] = useState(() => readPick(orgId));

  // A remembered project that was since archived or deleted falls back to the biggest five.
  const picked = pick === TOP ? undefined : projects.find((p) => p.projectId === pick);

  const choose = (projectId: string | null) => {
    const next = projectId ?? TOP;
    setPick(next);
    savePick(orgId, next);
  };

  const withTasks = projects.filter((p) => p.total > 0);
  const rings = [...withTasks]
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
    .slice(0, MAX_RINGS)
    .map((p) => ({ id: p.projectId, label: p.name, short: p.key, done: p.completed, total: p.total, color: toneColor(p.key) }));

  const description = picked
    ? "Share of this project's tasks that are done."
    : withTasks.length > MAX_RINGS
      ? `Share of tasks done in your ${MAX_RINGS} biggest projects (of ${formatCount(withTasks.length)}).`
      : "Share of each project's tasks that are done.";

  const picker = (
    <ProjectCombobox
      projects={projects.map((p) => ({ id: p.projectId, name: p.name, key: p.key }))}
      pickedId={picked?.projectId ?? null}
      allLabel={`Biggest ${MAX_RINGS}`}
      hint={(id) => {
        const p = projects.find((row) => row.projectId === id);
        return p && p.total > 0 ? `${percent(p.completed, p.total)}%` : 'no tasks';
      }}
      onChoose={choose}
      trigger={
        <Button variant="outline" size="sm" role="combobox" aria-label="Choose a project" title={picked?.name} className="max-w-[9.5rem] gap-1">
          <span className="truncate">{picked ? picked.name : `Biggest ${MAX_RINGS}`}</span>
          <ChevronsUpDown className="size-3.5 shrink-0 opacity-60" />
        </Button>
      }
    />
  );

  return (
    <ChartCard title="Project progress" description={description} action={projects.length > 1 ? picker : undefined}>
      {picked ? (
        <div className="flex flex-col items-center gap-4">
          {picked.total > 0 ? (
            // key: replay the fill animation when switching projects
            <Gauge key={picked.projectId} value={picked.completed} total={picked.total} caption="tasks done" color={toneColor(picked.key)} />
          ) : (
            <p className="py-8 text-center text-sm text-muted-foreground">{picked.name} has no tasks yet.</p>
          )}
          <Button asChild variant="ghost" size="sm">
            <Link to={projectPath(orgSlug, picked.key)}>
              Open project <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        </div>
      ) : rings.length > 0 ? (
        <RadialRings items={rings} />
      ) : (
        <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          No tasks in your projects yet.
        </p>
      )}
    </ChartCard>
  );
}
