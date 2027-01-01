import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { formatCount } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DashboardChartsSkeleton } from '@/components/PageSkeletons';
import { useCurrentOrg } from '@/hooks/useCurrentOrg';
import { useTaskInsights } from '@/hooks/useTasks';
import { boardPath } from '@/lib/paths';
import { averageVelocity, workloadItems, PRIORITY_COLOR, PRIORITY_LABELS, STATUS_COLOR, STATUS_LABELS } from '@/lib/tasks';
import { cn } from '@/lib/utils';
import { TASK_PRIORITIES, TASK_STATUSES } from '@/types/task';
import type { Project } from '@/types/project';
import { AreaTrend, BarList, ColumnChart, DonutChart, Gauge, SegmentedBar } from './Charts';
import { ProjectProgressCard } from './ProjectProgressCard';

export function ChartCard({
  title,
  description,
  children,
  className,
  action,
}: {
  title: string;
  description: string;
  children: ReactNode;
  className?: string;
  /** A control in the header's top-right corner, such as a picker. */
  action?: ReactNode;
}) {
  return (
    <Card className={cn('gap-4', className)}>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
        {action && <CardAction>{action}</CardAction>}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-center">{children}</CardContent>
    </Card>
  );
}

const weekFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
/** "11 Jan" for the week starting that Monday (UTC). */
const weekLabel = (weekStart: string) => weekFormat.format(new Date(`${weekStart}T00:00:00Z`));

const Empty = ({ children }: { children: ReactNode }) => (
  <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">{children}</p>
);

/** The dashboard's charts: for every active project in the organization, or just the one picked. */
export function DashboardInsights({ orgId, project }: { orgId: string; project?: Pick<Project, 'id' | 'name' | 'key'> }) {
  const { orgSlug } = useCurrentOrg();
  const { data, isLoading, error } = useTaskInsights(orgId, project?.id);

  if (error) return null; // the summary cards above already show a load error
  if (isLoading || !data) {
    return <DashboardChartsSkeleton />;
  }

  // A picked project with no tasks at all: point to its board instead of a page of empty charts.
  if (project && (data.projectCompletion[0]?.total ?? 0) === 0) {
    return (
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span>{project.name} has no tasks yet. Add one on its board to see charts here.</span>
          <Button asChild size="sm">
            <Link to={boardPath(orgSlug, project.key)}>Open board</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const totalTasks = TASK_STATUSES.reduce((n, s) => n + data.byStatus[s], 0);
  const openTotal = TASK_PRIORITIES.reduce((n, p) => n + data.openByPriority[p], 0);
  const people = workloadItems(data);
  const completedRecently = data.completedByDay.reduce((n, d) => n + d.count, 0);
  const { velocity, estimates } = data;
  const average = averageVelocity(velocity);

  return (
    <section aria-label="Charts" className="flex flex-col gap-4">
      <div className="stagger-in grid gap-4 lg:grid-cols-3">
        {project ? (
          <ChartCard title="Progress" description={`Share of ${project.name}'s tasks that are done.`}>
            <Gauge value={data.projectCompletion[0]?.completed ?? 0} total={data.projectCompletion[0]?.total ?? 0} caption="tasks done" />
          </ChartCard>
        ) : (
          <ProjectProgressCard orgId={orgId} projects={data.projectCompletion} />
        )}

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

        <ChartCard
          title="Workload"
          description={
            data.workloadPeople > data.workload.length
              ? `Open tasks per person: top ${data.workload.length} of ${formatCount(data.workloadPeople)} people.`
              : project
                ? 'Open tasks per person in this project.'
                : 'Open tasks per person.'
          }
        >
          {people.length > 0 ? <BarList items={people} /> : <Empty>No open tasks. Nice work.</Empty>}
        </ChartCard>
      </div>

      <div className="stagger-in grid gap-4 lg:grid-cols-3">
        <ChartCard
          className="lg:col-span-2"
          title="Completed tasks"
          description={`${formatCount(completedRecently)} finished in the last ${data.completedByDay.length} days.`}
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

      <div className="stagger-in grid gap-4 lg:grid-cols-3">
        <ChartCard
          className="lg:col-span-2"
          title="Velocity"
          description={
            estimates.everEstimated && average !== null
              ? `Story points completed per week. Average ${formatCount(average)} a week.`
              : 'Story points completed per week.'
          }
        >
          {estimates.everEstimated ? (
            <ColumnChart
              ariaLabel="Story points completed per week"
              items={velocity.map((w, i) => ({
                id: w.weekStart,
                label: i === velocity.length - 1 ? 'This week' : weekLabel(w.weekStart),
                value: w.points,
                color: 'var(--primary)',
              }))}
            />
          ) : (
            <Empty>Give tasks an estimate in the task panel (1–13 points) and completed work shows up here each week.</Empty>
          )}
        </ChartCard>

        <ChartCard
          title="Estimates"
          description={
            estimates.openTotal > 0 ? `${formatCount(estimates.openPoints)} points of open work.` : 'Points of open work.'
          }
        >
          {estimates.openTotal > 0 ? (
            <Gauge value={estimates.openEstimated} total={estimates.openTotal} caption="open tasks estimated" />
          ) : (
            <Empty>No open tasks.</Empty>
          )}
        </ChartCard>
      </div>
    </section>
  );
}
