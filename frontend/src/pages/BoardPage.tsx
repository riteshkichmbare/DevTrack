import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useProjectIdParam } from '@/components/ProjectKeyRoute';
import { OBJECT_ID, orgPath, projectPath } from '@/lib/paths';
import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  getFirstCollision,
  pointerWithin,
  rectIntersection,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { Archive, ArrowLeft, FolderX, ListTodo, Plus, SearchX } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { BoardColumnsSkeleton, BoardSkeleton } from '@/components/PageSkeletons';
import { FormError } from '@/components/FormError';
import { BoardColumn } from '@/components/board/BoardColumn';
import { BoardFilters } from '@/components/board/BoardFilters';
import { TaskCardBody } from '@/components/board/TaskCard';
import { TaskDetailsSheet } from '@/components/board/TaskDetailsSheet';
import { ProjectMembersPopover } from '@/components/board/ProjectMembersPopover';
import { useAuth } from '@/hooks/useAuth';
import { useCurrentOrg } from '@/hooks/useCurrentOrg';
import { useProject } from '@/hooks/useProjects';
import { useProjectTasks, useUpdateTask } from '@/hooks/useTasks';
import { useLiveProject } from '@/hooks/useRealtime';
import { hasFilters, matchesFilters, readFilters, withFilter, withoutFilters } from '@/lib/boardFilters';
import { getErrorMessage } from '@/lib/errors';
import { toneColor } from '@/lib/colors';
import { undoToast } from '@/lib/undo';
import { byPosition, positionBetween, STATUS_LABELS } from '@/lib/tasks';
import { ApiRequestError } from '@/services/api';
import type { ProjectPerson } from '@/types/project';
import { TASK_STATUSES, type Task, type TaskStatus } from '@/types/task';

/** Task ids per column, in display order. */
type Columns = Record<TaskStatus, string[]>;

const isStatus = (id: unknown): id is TaskStatus => TASK_STATUSES.includes(id as TaskStatus);

function emptyColumns(): Columns {
  return Object.fromEntries(TASK_STATUSES.map((s) => [s, [] as string[]])) as unknown as Columns;
}

function findColumn(columns: Columns, id: string): TaskStatus | undefined {
  if (isStatus(id)) return id;
  return TASK_STATUSES.find((s) => columns[s].includes(id));
}

export function BoardPage() {
  const { org, orgId, orgSlug } = useCurrentOrg();
  const projectId = useProjectIdParam();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);
  // ?task= holds the task key (WEB-12); old links have the task id, which still works.
  const taskParam = params.get('task');

  const projectQuery = useProject(orgId!, projectId);
  const tasksQuery = useProjectTasks(orgId!, projectId);
  const updateTask = useUpdateTask(orgId!, projectId ?? '');
  const project = projectQuery.data;
  const tasks = tasksQuery.data;
  useLiveProject(orgId, projectId, project?.id); // teammates' changes appear without a refresh

  const [quickAddColumn, setQuickAddColumn] = useState<TaskStatus | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  /** The board while a card is being dragged (or just dropped and waiting for the cache to update). */
  const [dragColumns, setDragColumns] = useState<Columns | null>(null);
  const lastDragEnd = useRef(0);
  /** Set on drop: the next change to the cached tasks (the optimistic update) replaces the drag layout. */
  const waitingForCache = useRef(false);

  const tasksById = useMemo(() => new Map((tasks ?? []).map((t) => [t.id, t])), [tasks]);
  const openTaskId =
    (taskParam && (OBJECT_ID.test(taskParam) ? taskParam : tasks?.find((t) => t.key === taskParam.toUpperCase())?.id)) || null;

  // Old links and notifications carry the task id: show the readable key in the address bar instead.
  const openTaskKey = openTaskId ? tasksById.get(openTaskId)?.key : undefined;
  useEffect(() => {
    if (!taskParam || !openTaskKey || taskParam === openTaskKey) return;
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        next.set('task', openTaskKey);
        return next;
      },
      { replace: true },
    );
  }, [taskParam, openTaskKey, setParams]);

  const visibleColumns = useMemo(() => {
    const columns = emptyColumns();
    for (const task of [...(tasks ?? [])].sort(byPosition)) {
      if (matchesFilters(task, filters, user?.id)) columns[task.status].push(task.id);
    }
    return columns;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, params, user?.id]);

  // A drop updates the cache (optimistically); once it has, show the cache again.
  useEffect(() => {
    if (!waitingForCache.current) return;
    waitingForCache.current = false;
    setDragColumns(null);
  }, [tasks]);

  const columns = dragColumns ?? visibleColumns;
  const columnsRef = useRef(columns);
  columnsRef.current = columns;

  /**
   * Which column or card the dragged card is over. Columns are as tall as the board, so a plain
   * "closest corners" check would prefer cards in the old column. Instead: the column under the
   * pointer (or, with the keyboard, the area overlapped most), then the nearest card inside it.
   */
  const collisionDetection: CollisionDetection = useCallback((args) => {
    const pointerHits = pointerWithin(args);
    const hits = pointerHits.length > 0 ? pointerHits : rectIntersection(args);
    const overId = getFirstCollision(hits, 'id');
    if (overId == null) return [];
    const cols = columnsRef.current;
    if (isStatus(overId) && cols[overId].length > 0) {
      const ids = new Set(cols[overId]);
      const nearest = closestCenter({
        ...args,
        droppableContainers: args.droppableContainers.filter((c) => ids.has(String(c.id))),
      });
      if (nearest.length > 0) return [nearest[0]!];
    }
    return [{ id: overId }];
  }, []);

  const people: ProjectPerson[] = useMemo(
    () => (project?.members ?? []).map(({ userId, name, email, avatarUrl }) => ({ userId, name, email, avatarUrl })),
    [project],
  );
  const allLabels = useMemo(
    () => [...new Set((tasks ?? []).flatMap((t) => t.labels))].sort((a, b) => a.localeCompare(b)),
    [tasks],
  );

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      // Space picks up and drops; Enter is kept for opening the task.
      keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space'] },
    }),
  );

  const openTask = useCallback(
    (taskId: string) => {
      if (Date.now() - lastDragEnd.current < 250) return; // the click that ends a drag is not an "open"
      setParams((p) => {
        const next = new URLSearchParams(p);
        next.set('task', tasksById.get(taskId)?.key ?? taskId);
        return next;
      });
    },
    [setParams, tasksById],
  );

  const closeTask = useCallback(() => {
    setParams((p) => {
      const next = new URLSearchParams(p);
      next.delete('task');
      return next;
    });
  }, [setParams]);

  // --- Loading and errors --------------------------------------------------------------------

  if (!org || projectQuery.isLoading) return <BoardSkeleton />;

  if (projectQuery.error instanceof ApiRequestError && projectQuery.error.status === 404) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-20 text-center">
        <FolderX className="size-10 text-muted-foreground" />
        <h1 className="text-xl font-semibold">Project not found</h1>
        <p className="text-sm text-muted-foreground">It may have been deleted, or it belongs to another organization.</p>
        <Button asChild>
          <Link to={orgPath(orgSlug, 'projects')}>Back to projects</Link>
        </Button>
      </div>
    );
  }

  if (projectQuery.error || !project) {
    return <FormError message={getErrorMessage(projectQuery.error)} />;
  }

  const archived = project.status === 'archived';
  const doneCount = tasks?.filter((t) => t.status === 'completed').length ?? 0;
  const isMember = project.members.some((m) => m.userId === user?.id);
  const canEdit = !archived && (org.role === 'owner' || org.role === 'admin' || isMember);
  const filtered = hasFilters(filters);
  const noTasksAtAll = tasks !== undefined && tasks.length === 0;
  const nothingMatches = !noTasksAtAll && filtered && TASK_STATUSES.every((s) => visibleColumns[s].length === 0);

  // --- Drag and drop -------------------------------------------------------------------------

  const onDragStart = ({ active }: DragStartEvent) => {
    setActiveId(String(active.id));
    setDragColumns(visibleColumns);
  };

  /** Moving over another column: move the card there now, so the column makes room for it. */
  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return;
    setDragColumns((current) => {
      const cols = current ?? visibleColumns;
      const activeKey = String(active.id);
      const from = findColumn(cols, activeKey);
      const to = findColumn(cols, String(over.id));
      if (!from || !to || from === to) return cols;
      const target = cols[to];
      const overIndex = isStatus(over.id) ? target.length : target.indexOf(String(over.id));
      return {
        ...cols,
        [from]: cols[from].filter((id) => id !== activeKey),
        [to]: [...target.slice(0, overIndex), activeKey, ...target.slice(overIndex)],
      };
    });
  };

  const onDragCancel = () => {
    setActiveId(null);
    setDragColumns(null);
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    lastDragEnd.current = Date.now();
    const taskId = String(active.id);
    const task = tasksById.get(taskId);
    const cols = dragColumns ?? visibleColumns;
    const to = over ? findColumn(cols, String(over.id)) : undefined;
    if (!task || !over || !to) return onDragCancel();

    // Reordering inside the column it ended in.
    let list = cols[to];
    const from = list.indexOf(taskId);
    const overIndex = isStatus(over.id) ? list.length - 1 : list.indexOf(String(over.id));
    if (from !== -1 && overIndex !== -1 && from !== overIndex) list = arrayMove(list, from, overIndex);
    const index = list.indexOf(taskId);

    // Neighbours in the new spot decide the new position (only this task changes).
    const before = tasksById.get(list[index - 1] ?? '')?.position;
    const after = tasksById.get(list[index + 1] ?? '')?.position;
    const sameSpot =
      to === task.status &&
      (before === undefined || before < task.position) &&
      (after === undefined || after > task.position);

    setActiveId(null);
    if (sameSpot) {
      setDragColumns(null);
      return;
    }

    setDragColumns({ ...cols, [to]: list }); // keep showing the drop until the cache catches up
    waitingForCache.current = true;
    updateTask.mutate(
      { taskId, changes: { status: to, position: positionBetween(before, after) } },
      {
        onError: (err) => {
          waitingForCache.current = false;
          setDragColumns(null);
          toast.error(`Could not move ${task.key}: ${getErrorMessage(err)}`);
        },
        onSuccess: () => {
          if (to === task.status) return; // reordering inside a column needs no undo
          undoToast(`${task.key} moved to ${STATUS_LABELS[to]}`, () =>
            updateTask.mutate(
              { taskId, changes: { status: task.status, position: task.position } },
              { onError: (err) => toast.error(`Could not undo: ${getErrorMessage(err)}`) },
            ),
          );
        },
      },
    );
  };

  const titleOf = (id: string | number) => tasksById.get(String(id))?.title ?? 'task';
  const columnOf = (id: string | number | undefined) => {
    if (id === undefined) return undefined;
    const status = findColumn(dragColumns ?? visibleColumns, String(id));
    return status ? STATUS_LABELS[status] : undefined;
  };
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${titleOf(active.id)} in ${columnOf(active.id)}.`,
    onDragOver: ({ active, over }) => (over ? `${titleOf(active.id)} is over ${columnOf(over.id)}.` : undefined),
    onDragEnd: ({ active, over }) =>
      over ? `Dropped ${titleOf(active.id)} in ${columnOf(over.id)}.` : `${titleOf(active.id)} was not moved.`,
    onDragCancel: ({ active }) => `Cancelled. ${titleOf(active.id)} was not moved.`,
  };

  const activeTask = activeId ? tasksById.get(activeId) : undefined;
  const boardTask = openTaskId ? tasksById.get(openTaskId) : undefined;

  return (
    <div className="-m-4 flex h-[calc(100dvh-3rem)] flex-col sm:-m-6 md:-m-8 md:h-[calc(100dvh-4rem-2px)]">
      <div className="flex flex-col gap-4 px-4 pt-5 pb-1 sm:px-6 sm:pt-6 md:px-8 md:pt-7">
        <Link
          to={projectPath(orgSlug, project.key)}
          className="flex w-fit items-center gap-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> Project overview
        </Link>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="grid size-9 shrink-0 place-items-center rounded-lg text-[0.65rem] font-semibold tracking-wide"
              style={{
                background: `color-mix(in oklab, ${toneColor(project.key)} 16%, transparent)`,
                color: `color-mix(in oklab, ${toneColor(project.key)} 85%, var(--foreground))`,
                boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${toneColor(project.key)} 25%, transparent)`,
              }}
              aria-hidden
            >
              {project.key}
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-[1.4rem] leading-tight font-semibold tracking-[-0.025em] sm:text-[1.6rem]">{project.name}</h1>
              {tasks && tasks.length > 0 && (
                <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="h-1 w-16 overflow-hidden rounded-full bg-chart-track" aria-hidden>
                    <span
                      className="block h-full rounded-full"
                      style={{ width: `${Math.round((doneCount / tasks.length) * 100)}%`, background: toneColor(project.key) }}
                    />
                  </span>
                  <span className="tabular-nums">
                    {doneCount} of {tasks.length} done
                  </span>
                </p>
              )}
            </div>
          </div>
          {archived && (
            <Badge variant="outline" className="gap-1">
              <Archive className="size-3" /> Archived: read-only
            </Badge>
          )}
          {!archived && !canEdit && (
            <span className="text-sm text-muted-foreground">Only project members can change tasks.</span>
          )}
          <div className="flex items-center gap-3 sm:ml-auto">
            <ProjectMembersPopover
              project={project}
              tasks={tasks}
              activeAssignee={filters.assignee}
              onShowTasks={(userId) => setParams((p) => withFilter(p, 'assignee', userId), { replace: true })}
              overviewHref={projectPath(orgSlug, project.key)}
            />
            {canEdit && (
              <Button size="lg" onClick={() => setQuickAddColumn('todo')}>
                <Plus /> Add task
              </Button>
            )}
          </div>
        </div>
        <BoardFilters people={people} labels={allLabels} />
      </div>

      {tasksQuery.error ? (
        <div className="p-4 md:p-8">
          <FormError message={getErrorMessage(tasksQuery.error)} />
          <Button variant="outline" className="mt-3" onClick={() => void tasksQuery.refetch()}>
            Try again
          </Button>
        </div>
      ) : tasksQuery.isLoading ? (
        <BoardColumnsSkeleton />
      ) : (
        <>
          {noTasksAtAll && (
            <div className="mx-4 mt-4 sm:mx-6 md:mx-8 flex flex-wrap items-center gap-3 rounded-2xl border border-dashed bg-card p-4">
              <ListTodo className="size-8 text-muted-foreground" aria-hidden />
              <div className="flex-1">
                <p className="font-medium">No tasks yet</p>
                <p className="text-sm text-muted-foreground">
                  {canEdit ? 'Add the first one, then drag it across the columns as work moves on.' : 'Tasks will appear here once someone adds them.'}
                </p>
              </div>
              {canEdit && <Button onClick={() => setQuickAddColumn('todo')}>Create your first task</Button>}
            </div>
          )}
          {nothingMatches && (
            <div className="mx-4 mt-4 sm:mx-6 md:mx-8 flex items-center gap-3 rounded-2xl border border-dashed bg-card p-4">
              <SearchX className="size-6 text-muted-foreground" aria-hidden />
              <p className="flex-1 text-sm">No tasks match these filters.</p>
              <Button variant="outline" size="sm" onClick={() => setParams((p) => withoutFilters(p), { replace: true })}>
                Clear filters
              </Button>
            </div>
          )}

          <DndContext
            sensors={sensors}
            collisionDetection={collisionDetection}
            onDragStart={onDragStart}
            onDragOver={onDragOver}
            onDragEnd={onDragEnd}
            onDragCancel={onDragCancel}
            accessibility={{
              announcements,
              screenReaderInstructions: {
                draggable:
                  'To move a task, press Space to pick it up. Use the arrow keys to move it, then press Space to drop it, or Escape to cancel. Press Enter to open it.',
              },
            }}
          >
            <div className="quiet-scroll relative flex min-h-0 flex-1 snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 py-4 sm:gap-4 sm:px-6 md:snap-none md:px-8" aria-label="Task board">
              {TASK_STATUSES.map((status) => (
                <BoardColumn
                  key={status}
                  orgId={orgId!}
                  projectId={project.id}
                  status={status}
                  tasks={columns[status].map((id) => tasksById.get(id)).filter((t): t is Task => Boolean(t))}
                  readOnly={!canEdit}
                  quickAddOpen={quickAddColumn === status}
                  onQuickAddChange={(open) => setQuickAddColumn(open ? status : null)}
                  onOpenTask={openTask}
                />
              ))}
            </div>
            <DragOverlay dropAnimation={{ duration: 150, easing: 'ease-out' }}>
              {activeTask ? <TaskCardBody task={activeTask} dragging /> : null}
            </DragOverlay>
          </DndContext>
        </>
      )}

      <TaskDetailsSheet
        orgId={orgId!}
        projectId={project.id}
        taskId={openTaskId}
        boardTask={boardTask}
        people={people}
        readOnly={!canEdit}
        onClose={closeTask}
      />
    </div>
  );
}
