import { Skeleton } from '@/components/ui/skeleton';
import { useTaskInsights } from '@/hooks/useTasks';
import { STATUS_COLOR, STATUS_LABELS } from '@/lib/tasks';
import { TASK_STATUSES } from '@/types/task';
import { BarList, ColumnChart, Gauge } from './Charts';
import { ChartCard } from './DashboardInsights';

/** One project's charts: how far along it is, where its tasks stand, and who has open work. */
export function ProjectInsights({ orgId, projectId }: { orgId: string; projectId: string }) {
  const { data, isLoading, error } = useTaskInsights(orgId, projectId);

  if (error) return null;
  if (isLoading || !data) {
    return (
      <div className="grid gap-4 md:grid-cols-3" role="status" aria-label="Loading charts">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-72 rounded-2xl" />
        ))}
      </div>
    );
  }

  const progress = data.projectCompletion[0] ?? { total: 0, completed: 0 };
  if (progress.total === 0) return null; // nothing to chart yet; the board invites the first task

  const people = [
    ...data.workload.map((w) => ({ id: w.userId, label: w.name, value: w.open })),
    ...(data.unassignedOpen > 0 ? [{ id: 'unassigned', label: 'Unassigned', value: data.unassignedOpen, muted: true }] : []),
  ];

  return (
    <section aria-label="Project charts" className="stagger-in grid gap-4 md:grid-cols-2 xl:grid-cols-[18rem_1fr_18rem]">
      <ChartCard title="Progress" description="Tasks completed so far.">
        <Gauge value={progress.completed} total={progress.total} caption="tasks done" />
      </ChartCard>
      <ChartCard title="Tasks by status" description="How the board is spread out." className="md:col-span-2 xl:col-span-1">
        <ColumnChart
          items={TASK_STATUSES.map((s) => ({ id: s, label: STATUS_LABELS[s], value: data.byStatus[s], color: STATUS_COLOR[s] }))}
        />
      </ChartCard>
      <ChartCard title="Who has open work" description="Open tasks per person in this project." className="md:col-span-2 xl:col-span-1">
        {people.length > 0 ? (
          <BarList items={people} />
        ) : (
          <p className="text-center text-sm text-muted-foreground">Everything here is done.</p>
        )}
      </ChartCard>
    </section>
  );
}
