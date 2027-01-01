import { useState, type KeyboardEvent } from 'react';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useChecklist } from '@/hooks/useTasks';
import { cn } from '@/lib/utils';
import type { ChecklistItem } from '@/types/task';

const MAX_ITEMS = 50;

type Props = { orgId: string; projectId: string; taskId: string; items: ChecklistItem[]; readOnly: boolean };

/** Break a task down: add, tick, edit, delete and drag items into order. */
export function TaskChecklist({ orgId, projectId, taskId, items, readOnly }: Props) {
  const checklist = useChecklist(orgId, projectId, taskId);
  const [draft, setDraft] = useState('');
  const done = items.filter((i) => i.done).length;
  const full = items.length >= MAX_ITEMS;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const addItem = () => {
    const text = draft.trim();
    if (!text || full) return;
    setDraft(''); // ready for the next one straight away
    checklist.add.mutate(text, { onError: () => setDraft(text) });
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = items.findIndex((i) => i.id === active.id);
    const to = items.findIndex((i) => i.id === over.id);
    if (from < 0 || to < 0) return;
    checklist.reorder.mutate(arrayMove(items, from, to).map((i) => i.id));
  };

  if (readOnly && items.length === 0) return null;

  return (
    <section aria-labelledby="task-checklist-heading" className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-3">
        <h3 id="task-checklist-heading" className="text-sm font-medium">
          Checklist
        </h3>
        {items.length > 0 && (
          <span className="text-xs text-muted-foreground tabular-nums">
            {done} of {items.length}
          </span>
        )}
      </div>

      {items.length > 0 && (
        <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div
            className={cn('h-full rounded-full transition-[width] duration-300', done === items.length ? 'bg-emerald-500' : 'bg-primary')}
            style={{ width: `${(done / items.length) * 100}%` }}
          />
        </div>
      )}

      {items.length > 0 && (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
            <ul className="flex flex-col">
              {items.map((item) => (
                <ChecklistRow
                  key={item.id}
                  item={item}
                  readOnly={readOnly}
                  onToggle={(checked) => checklist.update.mutate({ itemId: item.id, changes: { done: checked } })}
                  onRename={(text) => checklist.update.mutate({ itemId: item.id, changes: { text } })}
                  onDelete={() => checklist.remove.mutate(item.id)}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}

      {!readOnly && (
        <div className="flex items-center gap-2">
          <Input
            value={draft}
            maxLength={300}
            disabled={full}
            placeholder={full ? `A checklist can have at most ${MAX_ITEMS} items` : 'Add an item'}
            aria-label="Add a checklist item"
            className="h-8"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addItem();
              }
            }}
          />
          <Button variant="outline" size="icon-sm" aria-label="Add item" disabled={!draft.trim() || full} onClick={addItem}>
            <Plus />
          </Button>
        </div>
      )}
    </section>
  );
}

type RowProps = {
  item: ChecklistItem;
  readOnly: boolean;
  onToggle: (checked: boolean) => void;
  onRename: (text: string) => void;
  onDelete: () => void;
};

function ChecklistRow({ item, readOnly, onToggle, onRename, onDelete }: RowProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: readOnly,
  });
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(item.text);

  const startEditing = () => {
    if (readOnly) return;
    setValue(item.text);
    setEditing(true);
  };
  const commit = () => {
    setEditing(false);
    const text = value.trim();
    if (text && text !== item.text) onRename(text);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit();
    }
    // Escape cancels the edit. The pop-up stays open because the input is marked data-keeps-escape:
    // the dialog listens for Escape before this handler runs, so stopPropagation can't help.
    if (e.key === 'Escape') setEditing(false);
  };

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'group flex min-h-9 items-center gap-2 rounded-md px-1 hover:bg-muted/60',
        isDragging && 'relative z-10 bg-muted shadow-card',
      )}
    >
      {!readOnly && (
        <button
          ref={setActivatorNodeRef}
          type="button"
          aria-label={`Move "${item.text}"`}
          className="cursor-grab touch-none rounded p-0.5 text-muted-foreground/50 opacity-100 hover:text-foreground focus-visible:opacity-100 focus-visible:outline-2 sm:opacity-0 sm:group-hover:opacity-100"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="size-3.5" />
        </button>
      )}
      <input
        type="checkbox"
        checked={item.done}
        disabled={readOnly}
        onChange={(e) => onToggle(e.target.checked)}
        aria-label={item.text}
        className="size-4 shrink-0 cursor-pointer accent-[var(--primary)] disabled:cursor-default"
      />
      {editing ? (
        <Input
          autoFocus
          value={value}
          maxLength={300}
          aria-label="Edit checklist item"
          data-keeps-escape="true"
          className="h-7 flex-1"
          onChange={(e) => setValue(e.target.value)}
          onBlur={commit}
          onKeyDown={onKeyDown}
        />
      ) : (
        <button
          type="button"
          onClick={startEditing}
          disabled={readOnly}
          className={cn(
            'min-w-0 flex-1 py-1.5 text-left text-sm break-words disabled:cursor-default',
            item.done && 'text-muted-foreground line-through decoration-muted-foreground/50',
          )}
          title={item.done && item.doneBy ? `Done by ${item.doneBy.name}` : undefined}
        >
          {item.text}
        </button>
      )}
      {!readOnly && !editing && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Delete "${item.text}"`}
          className="text-muted-foreground opacity-100 hover:text-destructive focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
          onClick={onDelete}
        >
          <Trash2 />
        </Button>
      )}
    </li>
  );
}
