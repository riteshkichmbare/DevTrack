import type { KeyboardEvent } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { CalendarDays, ListChecks, MessageSquare } from 'lucide-react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { cn } from '@/lib/utils';
import { solidTone } from '@/lib/colors';
import { formatDueDate, isOverdue, pointsLabel } from '@/lib/tasks';
import { PriorityIcon } from './PriorityIcon';
import type { Task } from '@/types/task';

const MAX_LABELS = 2;

/** What a task looks like on the board (also used for the copy that follows the pointer while dragging). */
export function TaskCardBody({ task, dragging = false }: { task: Task; dragging?: boolean }) {
  const overdue = isOverdue(task);
  const extraLabels = task.labels.length - MAX_LABELS;

  return (
    <div
      className={cn(
        'flex flex-col gap-2.5 rounded-lg border bg-card px-3 py-3 text-left shadow-card transition-[border-color,background-color] duration-150 hover:border-foreground/15 hover:bg-[color-mix(in_oklab,var(--foreground)_2%,var(--card))]',
        dragging && 'border-foreground/20 shadow-2xl shadow-black/40', // no rotation: it skews the measured box and confuses keyboard moves
      )}
    >
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="tabular-nums">{task.key}</span>
        <span className="ml-auto">
          {task.assignee ? (
            <PersonAvatar name={task.assignee.name} avatarUrl={task.assignee.avatarUrl} size="sm" />
          ) : (
            <span className="sr-only">Unassigned</span>
          )}
        </span>
      </div>
      <div className="flex flex-col gap-1">
        <p className="line-clamp-3 text-[0.9rem] leading-snug font-medium break-words">{task.title}</p>
        {task.description && <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{task.description}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <span className="grid size-5 place-items-center rounded border">
          <PriorityIcon priority={task.priority} />
        </span>
        {task.points != null && (
          <span
            className="grid h-5 min-w-5 place-items-center rounded-full bg-foreground/[0.07] px-1.5 font-medium text-foreground/80 tabular-nums"
            aria-label={pointsLabel(task.points)}
            title={pointsLabel(task.points)}
          >
            {task.points}
          </span>
        )}
        {task.labels.slice(0, MAX_LABELS).map((label) => (
          <span key={label} className="flex h-5 max-w-32 items-center gap-1.5 rounded border px-1.5">
            <span className={cn('size-1.5 shrink-0 rounded-full', solidTone(label))} aria-hidden />
            <span className="truncate">{label}</span>
          </span>
        ))}
        {extraLabels > 0 && <span>+{extraLabels}</span>}
        {task.dueDate && (
          <span className={cn('flex h-5 items-center gap-1 rounded border px-1.5', overdue && 'border-destructive/40 text-destructive')}>
            <CalendarDays className="size-3" aria-hidden />
            <span>
              {overdue && <span className="sr-only">Overdue, due </span>}
              {formatDueDate(task.dueDate)}
            </span>
          </span>
        )}
        {(task.checklist?.length ?? 0) > 0 && <ChecklistBadge items={task.checklist} />}
        {task.commentCount > 0 && (
          <span className="flex items-center gap-1" aria-label={`${task.commentCount} comments`}>
            <MessageSquare className="size-3" aria-hidden />
            {task.commentCount}
          </span>
        )}
      </div>
    </div>
  );
}

/** "3/5" on the card; green once everything is ticked. */
function ChecklistBadge({ items }: { items: Task['checklist'] }) {
  const done = items.filter((i) => i.done).length;
  const complete = done === items.length;
  return (
    <span
      className={cn('flex h-5 items-center gap-1 rounded border px-1.5 tabular-nums', complete && 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400')}
      aria-label={`${done} of ${items.length} checklist items done`}
    >
      <ListChecks className="size-3" aria-hidden />
      {done}/{items.length}
    </span>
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
        'cursor-pointer touch-manipulation rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring',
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
