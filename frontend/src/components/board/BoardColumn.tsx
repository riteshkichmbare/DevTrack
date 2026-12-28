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
        'relative flex max-h-full w-[min(18rem,calc(100vw-3rem))] shrink-0 snap-start flex-col rounded-xl bg-muted/70 transition-colors',
        isOver && 'bg-accent',
      )}
    >
      <h2 id={headingId} className="flex items-center gap-2 px-3 pt-3 pb-2 text-sm font-semibold">
        <span className={cn('size-2 rounded-full', STATUS_DOT[status])} aria-hidden />
        {STATUS_LABELS[status]}
        <span className="ml-auto rounded-full bg-background px-2 py-0.5 text-xs font-medium text-muted-foreground">
          {tasks.length}
          <span className="sr-only"> tasks</span>
        </span>
      </h2>

      <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className="flex min-h-16 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
          {tasks.map((task) => (
            <SortableTaskCard key={task.id} task={task} disabled={readOnly} onOpen={onOpenTask} />
          ))}
          {tasks.length === 0 && !quickAddOpen && (
            <p className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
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
