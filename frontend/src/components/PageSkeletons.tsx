import { useLocation } from 'react-router-dom';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { TASK_STATUSES } from '@/types/task';

/*
 * Loading placeholders shaped like the page that is coming, so nothing jumps when data arrives.
 * Each one is a single role="status" region with a label for screen readers.
 */

function PageHeaderSkeleton({ action = false }: { action?: boolean }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-9 w-56 md:h-10" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      {action && <Skeleton className="h-9 w-32 rounded-lg" />}
    </div>
  );
}

/** One chart card: title, subtitle, plot area. */
export function ChartCardSkeleton({ className = 'h-80' }: { className?: string }) {
  return (
    <Card className={className}>
      <CardHeader className="gap-2">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-3 w-52" />
      </CardHeader>
      <CardContent className="flex flex-1 items-end gap-2 pb-6">
        {[55, 80, 40, 95, 65, 75, 50].map((h, i) => (
          <Skeleton key={i} className="flex-1 rounded-t-md rounded-b-none" style={{ height: `${h}%` }} />
        ))}
      </CardContent>
    </Card>
  );
}

function StatCardSkeleton() {
  return (
    <Card className="gap-3">
      <CardHeader className="flex flex-row items-center justify-between">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="size-9 rounded-xl" />
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <Skeleton className="h-9 w-14" />
        <Skeleton className="h-3 w-28" />
      </CardContent>
    </Card>
  );
}

/** Same grid as DashboardInsights. */
export function DashboardChartsSkeleton() {
  return (
    <div className="grid gap-4 lg:grid-cols-3" role="status" aria-label="Loading charts">
      {Array.from({ length: 3 }, (_, i) => (
        <ChartCardSkeleton key={i} />
      ))}
    </div>
  );
}

/** Same grid as ProjectInsights. */
export function ProjectChartsSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[18rem_1fr_18rem]" role="status" aria-label="Loading charts">
      <ChartCardSkeleton className="h-72" />
      <ChartCardSkeleton className="h-72 md:col-span-2 xl:col-span-1" />
      <ChartCardSkeleton className="h-72" />
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="Loading dashboard">
      <PageHeaderSkeleton />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <StatCardSkeleton key={i} />
        ))}
      </div>
      <DashboardChartsSkeleton />
    </div>
  );
}

/** A task card: title lines, then the key and an avatar. */
function TaskCardSkeleton({ wide }: { wide: boolean }) {
  return (
    <div className="flex flex-col gap-2.5 rounded-2xl border bg-card p-3">
      <Skeleton className={wide ? 'h-4 w-full' : 'h-4 w-4/5'} />
      {wide && <Skeleton className="h-4 w-3/5" />}
      <div className="flex items-center justify-between pt-1">
        <Skeleton className="h-3 w-12" />
        <Skeleton className="size-6 rounded-full" />
      </div>
    </div>
  );
}

export function BoardColumnsSkeleton() {
  return (
    <div className="flex gap-4 overflow-hidden px-4 py-4 md:px-8" role="status" aria-label="Loading tasks">
      {TASK_STATUSES.map((s, col) => (
        <div key={s} className="flex w-72 shrink-0 flex-col gap-2.5 rounded-3xl bg-column p-3">
          <div className="flex items-center gap-2 px-1 pb-1">
            <Skeleton className="size-2.5 rounded-full" />
            <Skeleton className="h-4 w-24" />
            <Skeleton className="ml-auto h-4 w-6 rounded-full" />
          </div>
          {Array.from({ length: 3 - (col % 3) }, (_, i) => (
            <TaskCardSkeleton key={i} wide={(i + col) % 2 === 0} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function BoardSkeleton() {
  return (
    <div className="flex flex-col gap-4" role="status" aria-label="Loading board">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-32" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Skeleton className="h-8 w-48" />
          <div className="flex gap-2">
            <Skeleton className="h-9 w-24 rounded-lg" />
            <Skeleton className="h-9 w-28 rounded-lg" />
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {[20, 24, 16, 28].map((w, i) => (
          <Skeleton key={i} className="h-8 rounded-full" style={{ width: `${w * 4}px` }} />
        ))}
      </div>
      <BoardColumnsSkeleton />
    </div>
  );
}

export function ProjectDetailSkeleton() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6" role="status" aria-label="Loading project">
      <Skeleton className="h-4 w-20" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-5 w-14 rounded-full" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Skeleton className="h-9 w-64" />
          <Skeleton className="h-9 w-32 rounded-lg" />
        </div>
        <Skeleton className="h-4 w-full max-w-xl" />
      </div>
      <ProjectChartsSkeleton />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Card>
          <CardHeader>
            <Skeleton className="h-5 w-28" />
          </CardHeader>
          <CardContent>
            <MemberRowsSkeleton rows={3} />
          </CardContent>
        </Card>
        <Card className="h-fit">
          <CardHeader>
            <Skeleton className="h-5 w-20" />
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="flex flex-col gap-1.5">
                <Skeleton className="h-3 w-16" />
                <Skeleton className="h-4 w-32" />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/** Rows of people: avatar, name and email, role pill. */
export function MemberRowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="flex flex-col divide-y" role="status" aria-label="Loading people">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 py-3">
          <Skeleton className="size-9 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className="h-4" style={{ width: `${[40, 32, 48, 36][i % 4]}%` }} />
            <Skeleton className="h-3" style={{ width: `${[55, 45, 60, 50][i % 4]}%` }} />
          </div>
          <Skeleton className="hidden h-7 w-24 rounded-lg sm:block" />
        </div>
      ))}
    </div>
  );
}

export function MembersSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="Loading members">
      <PageHeaderSkeleton action />
      <Card className="py-0">
        <CardContent className="px-6">
          <MemberRowsSkeleton rows={5} />
        </CardContent>
      </Card>
    </div>
  );
}

export function ProjectGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Loading projects">
      {Array.from({ length: count }, (_, i) => (
        <Card key={i} className="h-44 gap-3">
          <CardHeader className="flex flex-row items-center gap-3">
            <Skeleton className="size-10 rounded-xl" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-12" />
            </div>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col justify-between gap-3">
            <Skeleton className="h-3 w-full" />
            <div className="flex items-center justify-between">
              <div className="flex -space-x-2">
                {Array.from({ length: 3 }, (_, j) => (
                  <Skeleton key={j} className="size-7 rounded-full ring-2 ring-card" />
                ))}
              </div>
              <Skeleton className="h-3 w-16" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function ProjectsSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="Loading projects">
      <PageHeaderSkeleton action />
      <ProjectGridSkeleton />
    </div>
  );
}

/** Settings-style page: header and a few form cards. */
export function SettingsSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6" role="status" aria-label="Loading settings">
      <PageHeaderSkeleton />
      {Array.from({ length: 3 }, (_, i) => (
        <Card key={i}>
          <CardHeader className="gap-2">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-3 w-64 max-w-full" />
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-2/3" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

/**
 * The skeleton for whatever page the URL is about to show. Used while the organization or
 * project behind the URL is still loading.
 */
export function RouteSkeleton() {
  const { pathname } = useLocation();
  const path = pathname.replace(/\/+$/, '');
  if (/\/projects\/[^/]+\/board$/.test(path)) return <BoardSkeleton />;
  if (/\/projects\/[^/]+$/.test(path)) return <ProjectDetailSkeleton />;
  if (/\/projects$/.test(path)) return <ProjectsSkeleton />;
  if (/\/members$/.test(path)) return <MembersSkeleton />;
  if (/\/settings(\/|$)/.test(path)) return <SettingsSkeleton />;
  return <DashboardSkeleton />;
}
