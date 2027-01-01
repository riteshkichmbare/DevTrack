import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { cn } from '@/lib/utils';
import { STATUS_DOT, STATUS_LABELS } from '@/lib/tasks';
import type { Task, TaskStatus } from '@/types/task';
import { SortableTaskCard } from './TaskCard';
import { QuickAddTask } from './QuickAddTask';

type Props = {
  orgId: string;
  projectId: string;
  status: TaskStatus;
  tasks: Task[];
  readOnly: boolean;
  quickAddOpen: boolean;
  onQuickAddChange: (open: boolean) => void;
  onOpenTask: (taskId: string) => void;
};

/** One status column: a drop target with its cards in order, and quick add at the bottom. */
export function BoardColumn({ orgId, projectId, status, tasks, readOnly, quickAddOpen, onQuickAddChange, onOpenTask }: Props) {
  const { setNodeRef, isOver } = useDroppable({ id: status, data: { type: 'column' }, disabled: readOnly });
  const headingId = `column-${status}`;
  // Shown only once some task in the column has an estimate.
  const estimated = tasks.some((t) => t.points != null);
  const points = tasks.reduce((n, t) => n + (t.points ?? 0), 0);

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        // relative: keeps the screen-reader-only text inside (otherwise it widens the whole page)
        'relative flex max-h-full w-[calc(100vw-3.5rem)] shrink-0 snap-start flex-col rounded-xl border border-border/60 bg-column transition-colors sm:w-[19rem]',
        isOver && 'border-primary/40 bg-primary-soft',
      )}
    >
      <h2 id={headingId} className="flex items-center gap-2 px-3 pt-3 pb-2.5 text-sm font-medium">
        <span className={cn('size-2 rounded-full', STATUS_DOT[status])} aria-hidden />
        {STATUS_LABELS[status]}
        <span className="ml-auto rounded-full bg-foreground/[0.06] px-1.5 py-px text-[0.7rem] font-medium text-muted-foreground tabular-nums">
          {tasks.length}
          <span className="sr-only"> tasks</span>
        </span>
        {estimated && (
          <span className="text-[0.7rem] font-normal text-muted-foreground tabular-nums">
            {points} pts<span className="sr-only"> (points)</span>
          </span>
        )}
      </h2>

      <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className="quiet-scroll flex min-h-16 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
          {tasks.map((task) => (
            <SortableTaskCard key={task.id} task={task} disabled={readOnly} onOpen={onOpenTask} />
          ))}
          {tasks.length === 0 && !quickAddOpen && (
            <p className="rounded-lg border border-dashed px-3 py-5 text-center text-xs text-muted-foreground">
              {readOnly ? 'No tasks' : 'Drop tasks here'}
            </p>
          )}
        </div>
      </SortableContext>

      {!readOnly && (
        <div className="px-2 pb-2">
          <QuickAddTask
            orgId={orgId}
            projectId={projectId}
            status={status}
            open={quickAddOpen}
            onOpenChange={onQuickAddChange}
          />
        </div>
      )}
    </section>
  );
}
