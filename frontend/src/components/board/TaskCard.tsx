import type { KeyboardEvent } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { CalendarDays, MessageSquare } from 'lucide-react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { cn } from '@/lib/utils';
import { formatDueDate, isOverdue, PRIORITY_BADGE, PRIORITY_LABELS } from '@/lib/tasks';
import type { Task } from '@/types/task';

const MAX_LABELS = 2;

/** What a task looks like on the board (also used for the copy that follows the pointer while dragging). */
export function TaskCardBody({ task, dragging = false }: { task: Task; dragging?: boolean }) {
  const overdue = isOverdue(task);
  const extraLabels = task.labels.length - MAX_LABELS;

  return (
    <div
      className={cn(
        'flex flex-col gap-2 rounded-lg border bg-background p-3 text-left shadow-xs transition-shadow',
        dragging && 'shadow-lg ring-2 ring-ring/40', // no rotation: it skews the measured box and confuses keyboard moves
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs text-muted-foreground">{task.key}</span>
        <span className={cn('rounded px-1.5 py-0.5 text-[11px] font-medium', PRIORITY_BADGE[task.priority])}>
          {PRIORITY_LABELS[task.priority]}
        </span>
      </div>
      <p className="line-clamp-3 text-sm font-medium break-words">{task.title}</p>
      {task.labels.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {task.labels.slice(0, MAX_LABELS).map((label) => (
            <span key={label} className="max-w-full truncate rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
              {label}
            </span>
          ))}
          {extraLabels > 0 && <span className="text-[11px] text-muted-foreground">+{extraLabels}</span>}
        </div>
      )}
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        {task.dueDate && (
          <span className={cn('flex items-center gap-1', overdue && 'font-medium text-red-600 dark:text-red-400')}>
            <CalendarDays className="size-3.5" aria-hidden />
            <span>
              {overdue && <span className="sr-only">Overdue, due </span>}
              {formatDueDate(task.dueDate)}
            </span>
          </span>
        )}
        {task.commentCount > 0 && (
          <span className="flex items-center gap-1" aria-label={`${task.commentCount} comments`}>
            <MessageSquare className="size-3.5" aria-hidden />
            {task.commentCount}
          </span>
        )}
        <span className="ml-auto">
          {task.assignee ? (
            <PersonAvatar name={task.assignee.name} avatarUrl={task.assignee.avatarUrl} size="sm" />
          ) : (
            <span className="sr-only">Unassigned</span>
          )}
        </span>
      </div>
    </div>
  );
}

type Props = { task: Task; disabled: boolean; onOpen: (taskId: string) => void };

/**
 * A draggable card. Mouse: drag after moving 5px (a plain click opens the task).
 * Touch: press and hold. Keyboard: Space to pick up, arrows to move, Space to drop, Enter to open.
 */
export function SortableTaskCard({ task, disabled, onOpen }: Props) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    data: { type: 'task', status: task.status },
    disabled,
  });

  // A read-only card can still be opened, so it must not be announced as disabled.
  const { 'aria-disabled': _disabled, ...a11y } = attributes;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    listeners?.onKeyDown?.(event);
    if (event.key === 'Enter' && !event.defaultPrevented) onOpen(task.id);
  };

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'cursor-pointer touch-manipulation rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        !disabled && 'active:cursor-grabbing',
        isDragging && 'opacity-40',
      )}
      {...a11y}
      {...listeners}
      onKeyDown={onKeyDown}
      onClick={() => onOpen(task.id)}
      aria-label={`${task.key}: ${task.title}`}
      aria-roledescription={disabled ? 'task' : 'draggable task'}
    >
      <TaskCardBody task={task} />
    </div>
  );
}
