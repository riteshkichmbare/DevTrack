import type { KeyboardEvent } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { CalendarDays, MessageSquare } from 'lucide-react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { cn } from '@/lib/utils';
import { labelTone } from '@/lib/colors';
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
        'flex flex-col gap-2.5 rounded-2xl border border-transparent bg-card p-3.5 text-left shadow-card transition-[box-shadow,border-color,translate] duration-200 hover:border-primary/25',
        !dragging && 'hover:-translate-y-0.5 hover:shadow-md motion-reduce:hover:translate-y-0',
        dragging && 'shadow-xl ring-2 ring-primary/40', // no rotation: it skews the measured box and confuses keyboard moves
      )}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', PRIORITY_BADGE[task.priority])}>
          {PRIORITY_LABELS[task.priority]}
        </span>
        {task.labels.slice(0, MAX_LABELS).map((label) => (
          <span key={label} className={cn('max-w-32 truncate rounded-full px-2 py-0.5 text-[11px] font-medium', labelTone(label))}>
            {label}
          </span>
        ))}
        {extraLabels > 0 && <span className="text-[11px] font-medium text-muted-foreground">+{extraLabels}</span>}
      </div>
      <div className="flex flex-col gap-1">
        <p className="line-clamp-3 text-[0.9rem] leading-snug font-semibold break-words">{task.title}</p>
        {task.description && <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{task.description}</p>}
      </div>
      <div className="flex items-center gap-3 border-t border-border/70 pt-2.5 text-xs text-muted-foreground">
        <span className="font-medium tabular-nums">{task.key}</span>
        {task.dueDate && (
          <span className={cn('flex items-center gap-1', overdue && 'font-semibold text-rose-600 dark:text-rose-400')}>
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
        'cursor-pointer touch-manipulation rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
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
