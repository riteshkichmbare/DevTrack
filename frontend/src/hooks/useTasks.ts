import { useCallback } from 'react';
import { useMutation, useQueries, useQuery, useQueryClient, type Mutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { getErrorMessage } from '@/lib/errors';
import { UNDO_MS, undoToast } from '@/lib/undo';
import * as taskService from '@/services/tasks';
import type { ChecklistItem, CreateTaskInput, Task, TaskDetail, UpdateTaskInput } from '@/types/task';

/** Everything task-related lives under ['organizations', orgId, 'tasks'], so switching organizations never mixes data. */
const tasksRoot = (orgId: string) => ['organizations', orgId, 'tasks'] as const;
export const projectTasksQueryKey = (orgId: string, projectId: string) => [...tasksRoot(orgId), 'project', projectId] as const;
export const taskQueryKey = (orgId: string, taskId: string) => [...tasksRoot(orgId), 'detail', taskId] as const;
export const taskSummaryQueryKey = (orgId: string) => [...tasksRoot(orgId), 'summary'] as const;
export const taskInsightsQueryKey = (orgId: string, projectId?: string) =>
  [...tasksRoot(orgId), 'insights', projectId ?? 'all'] as const;

/**
 * Deletes that are still waiting out their Undo window, sent at once if the page is closed.
 * Until then the task stays on the server, so nothing may put it back on the board: not a
 * reloaded list, and not the late answer to an edit made just before the delete.
 */
const pendingDeletes = new Map<string, () => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    for (const flush of [...pendingDeletes.values()]) flush();
  });
}

/**
 * True when `incoming` is an older saved state than `cached`: a slow response or a live event
 * that arrives after a newer one must not put old data back on screen.
 */
export function isOlderTask(incoming: Pick<Task, 'updatedAt'>, cached: Pick<Task, 'updatedAt'> | undefined): boolean {
  if (!cached) return false;
  return new Date(incoming.updatedAt).getTime() < new Date(cached.updatedAt).getTime();
}

/** Marks a mutation as a change to one task (checklist edits carry no `taskId` in their variables). */
export const taskMutationKey = (taskId: string) => ['task', taskId] as const;

/** True when `m` is a change to task `taskId`: by its key, or by `taskId` in its variables. */
export function isTaskMutation(m: Mutation<unknown, unknown, unknown, unknown>, taskId: string): boolean {
  const key = m.options.mutationKey;
  if (key?.[0] === 'task' && key[1] === taskId) return true;
  return (m.state.variables as { taskId?: string } | undefined)?.taskId === taskId;
}

/** All tasks of one project (the board). */
export function useProjectTasks(orgId: string, projectId: string | undefined) {
  return useQuery({
    queryKey: projectTasksQueryKey(orgId, projectId ?? ''),
    queryFn: async () => (await taskService.listProjectTasks(orgId, projectId!)).filter((t) => !pendingDeletes.has(t.id)),
    enabled: Boolean(projectId),
  });
}

/** One task with its comments (the details panel). */
export function useTask(orgId: string, taskId: string | null) {
  return useQuery({
    queryKey: taskQueryKey(orgId, taskId ?? ''),
    queryFn: () => taskService.getTask(orgId, taskId!),
    enabled: Boolean(taskId),
    retry: false,
  });
}

/** Chart numbers for the whole organization, or one project. */
export function useTaskInsights(orgId: string, projectId?: string) {
  return useQuery({
    queryKey: taskInsightsQueryKey(orgId, projectId),
    queryFn: () => taskService.getTaskInsights(orgId, projectId),
  });
}

export function useTaskSummary(orgId: string) {
  return useQuery({ queryKey: taskSummaryQueryKey(orgId), queryFn: () => taskService.getTaskSummary(orgId) });
}

/** Keeps the board list, the open task and the dashboard numbers in step after a change. */
function useTaskCache(orgId: string, projectId: string) {
  const queryClient = useQueryClient();
  const listKey = projectTasksQueryKey(orgId, projectId);
  return {
    queryClient,
    listKey,
    putTask(task: Task) {
      if (pendingDeletes.has(task.id)) return;
      queryClient.setQueryData<Task[]>(listKey, (old) =>
        old?.some((t) => t.id === task.id)
          ? old.map((t) => (t.id === task.id && !isOlderTask(task, t) ? task : t))
          : [...(old ?? []), task],
      );
      queryClient.setQueryData<TaskDetail>(taskQueryKey(orgId, task.id), (old) =>
        old && !isOlderTask(task, old.task) ? { ...old, task } : old,
      );
    },
    refreshSummary() {
      void queryClient.invalidateQueries({ queryKey: taskSummaryQueryKey(orgId) });
      void queryClient.invalidateQueries({ queryKey: [...tasksRoot(orgId), 'insights'] });
    },
  };
}

export function useCreateTask(orgId: string, projectId: string) {
  const cache = useTaskCache(orgId, projectId);
  return useMutation({
    mutationFn: (input: CreateTaskInput) => taskService.createTask(orgId, projectId, input),
    onSuccess: (task) => {
      cache.putTask(task);
      cache.refreshSummary();
    },
  });
}

/**
 * Any change to a task, including drag and drop (status + position).
 * The board updates at once (optimistic); if the server refuses, the old state comes back
 * and the caller shows the error.
 */
export function useUpdateTask(orgId: string, projectId: string) {
  const cache = useTaskCache(orgId, projectId);
  const { queryClient, listKey } = cache;

  return useMutation({
    mutationFn: ({ taskId, changes }: { taskId: string; changes: UpdateTaskInput }) =>
      taskService.updateTask(orgId, taskId, changes),

    onMutate: async ({ taskId, changes }) => {
      await queryClient.cancelQueries({ queryKey: listKey });
      const detailKey = taskQueryKey(orgId, taskId);
      const previousList = queryClient.getQueryData<Task[]>(listKey);
      const previousDetail = queryClient.getQueryData<TaskDetail>(detailKey);

      // Only fields the board can show without the server (assignee needs the person, so it waits).
      const { assigneeId: _assigneeId, ...visible } = changes;
      const apply = (t: Task): Task => ({ ...t, ...visible });
      queryClient.setQueryData<Task[]>(listKey, (old) => old?.map((t) => (t.id === taskId ? apply(t) : t)));
      queryClient.setQueryData<TaskDetail>(detailKey, (old) => (old ? { ...old, task: apply(old.task) } : old));

      return { previousList, previousDetail, detailKey };
    },

    onError: (_err, _vars, context) => {
      if (!context) return;
      queryClient.setQueryData(listKey, context.previousList);
      queryClient.setQueryData(context.detailKey, context.previousDetail);
    },

    onSuccess: (task, variables) => {
      const { changes } = variables;
      cache.putTask(task);
      // Our own change adds history lines; the live event skips this tab, so reload the open task.
      // Not while another edit of this task is still saving: the reload would briefly show its old
      // value. That edit's own success reloads it.
      const otherEditSaving = queryClient.isMutating({
        predicate: (m) => m.state.variables !== variables && isTaskMutation(m, task.id),
      });
      if (otherEditSaving === 0) void queryClient.invalidateQueries({ queryKey: taskQueryKey(orgId, task.id), exact: true });
      // The server renumbered the column (positions got too close): reload the board.
      if (changes.position !== undefined && task.position !== changes.position) {
        void queryClient.invalidateQueries({ queryKey: listKey });
      }
    },

    onSettled: () => cache.refreshSummary(),
  });
}

export function useDeleteTask(orgId: string, projectId: string) {
  const cache = useTaskCache(orgId, projectId);
  return useMutation({
    mutationFn: (taskId: string) => taskService.deleteTask(orgId, taskId),
    onSuccess: (_data, taskId) => {
      cache.queryClient.setQueryData<Task[]>(cache.listKey, (old) => old?.filter((t) => t.id !== taskId));
      cache.queryClient.removeQueries({ queryKey: taskQueryKey(orgId, taskId) });
      cache.refreshSummary();
    },
  });
}

/**
 * Deletes a task with an Undo toast instead of a confirmation: the task leaves the board at once,
 * and the server delete is only sent when the toast closes without Undo.
 */
export function useDeleteTaskWithUndo(orgId: string, projectId: string) {
  const cache = useTaskCache(orgId, projectId);
  return useCallback(
    (task: Task) => {
      const { queryClient, listKey } = cache;
      const restore = () =>
        queryClient.setQueryData<Task[]>(listKey, (old) => (old && !old.some((t) => t.id === task.id) ? [...old, task] : old));
      queryClient.setQueryData<Task[]>(listKey, (old) => old?.filter((t) => t.id !== task.id));

      let settled = false;
      const send = (keepalive = false) => {
        if (settled) return;
        settled = true;
        pendingDeletes.delete(task.id);
        window.clearTimeout(safety);
        taskService
          .deleteTask(orgId, task.id, keepalive)
          .then(() => {
            queryClient.setQueryData<Task[]>(listKey, (old) => old?.filter((t) => t.id !== task.id));
            queryClient.removeQueries({ queryKey: taskQueryKey(orgId, task.id) });
            cache.refreshSummary();
          })
          .catch((err: unknown) => {
            restore();
            toast.error(`Could not delete ${task.key}: ${getErrorMessage(err)}`);
          });
      };
      // Normally the toast closing sends it; this covers a toast that never reports closing.
      const safety = window.setTimeout(() => send(), UNDO_MS + 10_000);
      pendingDeletes.set(task.id, () => send(true));

      undoToast(
        `${task.key} deleted`,
        () => {
          if (settled) return;
          settled = true;
          pendingDeletes.delete(task.id);
          window.clearTimeout(safety);
          restore();
          toast.success(`${task.key} is back`);
        },
        { onClose: () => send() },
      );
    },
    [cache, orgId],
  );
}

/**
 * A task's checklist. Ticking and reordering show at once and roll back if the server says no;
 * every answer updates the board and the open task, and reloads the open task's history.
 */
export function useChecklist(orgId: string, projectId: string, taskId: string) {
  const cache = useTaskCache(orgId, projectId);
  const { queryClient, listKey } = cache;
  const detailKey = taskQueryKey(orgId, taskId);
  const mutationKey = taskMutationKey(taskId);

  /** Applies `change` to this task on the board and in the panel. */
  const apply = (change: (task: Task) => Task) => {
    queryClient.setQueryData<Task[]>(listKey, (old) => old?.map((t) => (t.id === taskId ? change(t) : t)));
    queryClient.setQueryData<TaskDetail>(detailKey, (old) => (old ? { ...old, task: change(old.task) } : old));
  };
  /** The checklist as shown right now (before this change). */
  const current = () =>
    queryClient.getQueryData<TaskDetail>(detailKey)?.task.checklist ??
    queryClient.getQueryData<Task[]>(listKey)?.find((t) => t.id === taskId)?.checklist ??
    [];

  /** Shows `change` now; returns the undo for just this change. */
  const optimistic = async (change: (task: Task) => Task, undo: (task: Task) => Task) => {
    await queryClient.cancelQueries({ queryKey: detailKey, exact: true });
    apply(change);
    return { undo };
  };
  /** No other change to this task still saving (this one is still counted while its callbacks run). */
  const lastSaving = () => queryClient.isMutating({ predicate: (m) => isTaskMutation(m, taskId) }) <= 1;
  const saved = (task: Task) => {
    cache.putTask(task);
    // History lines. Not mid-burst: the reload would briefly untick items that are still saving.
    if (lastSaving()) void queryClient.invalidateQueries({ queryKey: detailKey, exact: true });
  };
  const onError = (err: unknown, _vars: unknown, context: { undo: (task: Task) => Task } | undefined) => {
    // Undo only this change: anything saved or received meanwhile stays.
    if (context) apply(context.undo);
    if (lastSaving()) void queryClient.invalidateQueries({ queryKey: detailKey, exact: true });
    toast.error(getErrorMessage(err));
  };

  const add = useMutation({
    mutationKey,
    mutationFn: (text: string) => taskService.addChecklistItem(orgId, taskId, text),
    onSuccess: saved,
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const update = useMutation({
    mutationKey,
    mutationFn: ({ itemId, changes }: { itemId: string; changes: { text?: string; done?: boolean } }) =>
      taskService.updateChecklistItem(orgId, taskId, itemId, changes),
    onMutate: ({ itemId, changes }) => {
      const before = current().find((i) => i.id === itemId);
      const restore = before ? { text: before.text, done: before.done, doneBy: before.doneBy, doneAt: before.doneAt } : {};
      const patch = (fields: Partial<ChecklistItem>) => (t: Task) => ({
        ...t,
        checklist: t.checklist.map((i) => (i.id === itemId ? { ...i, ...fields } : i)),
      });
      return optimistic(patch(changes), patch(restore));
    },
    onSuccess: saved,
    onError,
  });

  const remove = useMutation({
    mutationKey,
    mutationFn: (itemId: string) => taskService.deleteChecklistItem(orgId, taskId, itemId),
    onMutate: (itemId) => {
      const list = current();
      const index = list.findIndex((i) => i.id === itemId);
      const item = list[index];
      return optimistic(
        (t) => ({ ...t, checklist: t.checklist.filter((i) => i.id !== itemId) }),
        (t) => {
          if (!item || t.checklist.some((i) => i.id === itemId)) return t;
          const checklist = [...t.checklist];
          checklist.splice(Math.min(index, checklist.length), 0, item);
          return { ...t, checklist };
        },
      );
    },
    onSuccess: saved,
    onError,
  });

  /** `ids` first, in that order; items not in `ids` keep their place at the end. */
  const inOrder = (ids: string[]) => (t: Task) => {
    const byId = new Map(t.checklist.map((i) => [i.id, i]));
    const listed = ids.map((id) => byId.get(id)).filter((i): i is ChecklistItem => Boolean(i));
    return { ...t, checklist: [...listed, ...t.checklist.filter((i) => !ids.includes(i.id))] };
  };

  const reorder = useMutation({
    mutationKey,
    mutationFn: (itemIds: string[]) => taskService.reorderChecklist(orgId, taskId, itemIds),
    onMutate: (itemIds) => optimistic(inOrder(itemIds), inOrder(current().map((i) => i.id))),
    onSuccess: saved,
    onError,
  });

  return { add, update, remove, reorder };
}

export function useAddComment(orgId: string, projectId: string, taskId: string) {
  const cache = useTaskCache(orgId, projectId);
  return useMutation({
    mutationFn: (body: string) => taskService.addComment(orgId, taskId, body),
    onSuccess: (comment) => {
      cache.queryClient.setQueryData<TaskDetail>(taskQueryKey(orgId, taskId), (old) =>
        old ? { ...old, task: { ...old.task, commentCount: old.task.commentCount + 1 }, comments: [...old.comments, comment] } : old,
      );
      cache.queryClient.setQueryData<Task[]>(cache.listKey, (old) =>
        old?.map((t) => (t.id === taskId ? { ...t, commentCount: t.commentCount + 1 } : t)),
      );
    },
  });
}

/** The dashboard numbers for each of the given organizations (My profile adds them up). */
export function useTaskSummaries(orgIds: string[]) {
  return useQueries({
    queries: orgIds.map((orgId) => ({
      queryKey: taskSummaryQueryKey(orgId),
      queryFn: () => taskService.getTaskSummary(orgId),
    })),
  });
}
