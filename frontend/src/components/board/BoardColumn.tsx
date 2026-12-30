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

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        // relative: keeps the screen-reader-only text inside (otherwise it widens the whole page)
        'relative flex max-h-full w-[min(19rem,calc(100vw-3rem))] shrink-0 snap-start flex-col rounded-3xl bg-column transition-colors',
        isOver && 'bg-primary-soft ring-2 ring-primary/30',
      )}
    >
      <h2 id={headingId} className="flex items-center gap-2 px-4 pt-4 pb-3 text-sm font-semibold">
        <span className={cn('size-2 rounded-full', STATUS_DOT[status])} aria-hidden />
        {STATUS_LABELS[status]}
        <span className="rounded-full bg-card px-2 py-0.5 text-xs font-semibold text-muted-foreground tabular-nums shadow-xs">
          {tasks.length}
          <span className="sr-only"> tasks</span>
        </span>
      </h2>

      <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className="flex min-h-16 flex-1 flex-col gap-2.5 overflow-y-auto px-2.5 pb-2.5">
          {tasks.map((task) => (
            <SortableTaskCard key={task.id} task={task} disabled={readOnly} onOpen={onOpenTask} />
          ))}
          {tasks.length === 0 && !quickAddOpen && (
            <p className="rounded-2xl border-2 border-dashed border-border px-3 py-5 text-center text-xs text-muted-foreground">
              {readOnly ? 'No tasks' : 'Drop tasks here'}
            </p>
          )}
        </div>
      </SortableContext>

      {!readOnly && (
        <div className="px-2.5 pb-2.5">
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
