import type { ReactNode } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useTaskInsights } from '@/hooks/useTasks';
import { PRIORITY_COLOR, PRIORITY_LABELS, STATUS_COLOR, STATUS_LABELS } from '@/lib/tasks';
import { cn } from '@/lib/utils';
import { TASK_PRIORITIES, TASK_STATUSES } from '@/types/task';
import { AreaTrend, BarList, DonutChart, RadialRings, SegmentedBar } from './Charts';

const MAX_RINGS = 5;

export function ChartCard({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn('gap-4', className)}>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-center">{children}</CardContent>
    </Card>
  );
}

const Empty = ({ children }: { children: ReactNode }) => (
  <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">{children}</p>
);

/** The dashboard's charts, for every active project in the organization. */
export function DashboardInsights({ orgId }: { orgId: string }) {
  const { data, isLoading, error } = useTaskInsights(orgId);

  if (error) return null; // the summary cards above already show a load error
  if (isLoading || !data) {
    return (
      <div className="grid gap-4 lg:grid-cols-3" role="status" aria-label="Loading charts">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-80 rounded-2xl" />
        ))}
      </div>
    );
  }

  const totalTasks = TASK_STATUSES.reduce((n, s) => n + data.byStatus[s], 0);
  const rings = data.projectCompletion
    .filter((p) => p.total > 0)
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
    .slice(0, MAX_RINGS)
    .map((p) => ({ id: p.projectId, label: p.name, done: p.completed, total: p.total }));
  const openTotal = TASK_PRIORITIES.reduce((n, p) => n + data.openByPriority[p], 0);
  const people = [
    ...data.workload.map((w) => ({ id: w.userId, label: w.name, value: w.open })),
    ...(data.unassignedOpen > 0 ? [{ id: 'unassigned', label: 'Unassigned', value: data.unassignedOpen, muted: true }] : []),
  ];
  const completedRecently = data.completedByDay.reduce((n, d) => n + d.count, 0);

  return (
    <section aria-label="Charts" className="flex flex-col gap-4">
      <div className="stagger-in grid gap-4 lg:grid-cols-3">
        <ChartCard title="Project progress" description="Share of each project's tasks that are done.">
          {rings.length > 0 ? <RadialRings items={rings} /> : <Empty>No tasks in your projects yet.</Empty>}
        </ChartCard>

        <ChartCard title="Tasks by status" description="Where every task stands right now.">
          {totalTasks > 0 ? (
            <DonutChart
              centerLabel="tasks"
              slices={TASK_STATUSES.map((s) => ({ id: s, label: STATUS_LABELS[s], value: data.byStatus[s], color: STATUS_COLOR[s] }))}
            />
          ) : (
            <Empty>Tasks will show up here once you add some.</Empty>
          )}
        </ChartCard>

        <ChartCard title="Workload" description="Open tasks per person.">
          {people.length > 0 ? <BarList items={people} /> : <Empty>No open tasks. Nice work.</Empty>}
        </ChartCard>
      </div>

      <div className="stagger-in grid gap-4 lg:grid-cols-3">
        <ChartCard
          className="lg:col-span-2"
          title="Completed tasks"
          description={`${completedRecently} finished in the last ${data.completedByDay.length} days.`}
        >
          <AreaTrend points={data.completedByDay} unit={['task completed', 'tasks completed']} />
        </ChartCard>

        <ChartCard title="Open tasks by priority" description="What is still to do, from low to urgent.">
          {openTotal > 0 ? (
            <SegmentedBar
              ariaLabel="Open tasks by priority"
              parts={TASK_PRIORITIES.map((p) => ({
                id: p,
                label: PRIORITY_LABELS[p],
                value: data.openByPriority[p],
                color: PRIORITY_COLOR[p],
              }))}
            />
          ) : (
            <Empty>No open tasks.</Empty>
          )}
        </ChartCard>
      </div>
    </section>
  );
}
