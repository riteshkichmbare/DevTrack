import { useEffect } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { disconnectSocket, getSocket } from '@/lib/realtime';
import { NOTIFICATIONS_QUERY_KEY } from '@/hooks/useNotifications';
import { isOlderTask, isTaskMutation, projectTasksQueryKey, taskQueryKey } from '@/hooks/useTasks';
import type { Task, TaskDetail } from '@/types/task';

type PublicTask = Omit<Task, 'canDelete'>;

/** Connects while logged in; keeps the bell live. Mount once, in the app layout. */
export function useRealtime(enabled: boolean) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;
    const socket = getSocket();
    if (!socket) return;

    const refreshBell = () => void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_QUERY_KEY, exact: true });
    let connectedBefore = socket.connected;
    const onConnect = () => {
      if (connectedBefore) refreshBell(); // catch up on anything missed while offline
      connectedBefore = true;
    };

    socket.on('notification:created', refreshBell);
    socket.on('connect', onConnect);
    socket.connect();
    return () => {
      socket.off('notification:created', refreshBell);
      socket.off('connect', onConnect);
      // Leaving the app (logged out, session expired): never reuse this connection for whoever
      // logs in next in this tab.
      disconnectSocket();
    };
  }, [enabled, queryClient]);
}

/** A changed task from someone else: keep our own `canDelete`, which depends on who is looking. */
function mergeTask(old: Task | undefined, incoming: PublicTask): Task {
  return { ...incoming, canDelete: old?.canDelete ?? false } as Task;
}

function applyTaskUpdate(queryClient: QueryClient, listKey: readonly unknown[], detailKey: readonly unknown[], task: PublicTask) {
  // Our own change to this task is on its way: its response is newer and will include this one.
  // Applying the event now would briefly move the card back (e.g. to its old column).
  const mineInFlight = queryClient.isMutating({
    predicate: (m) => isTaskMutation(m, task.id),
  });
  if (mineInFlight > 0) return;
  queryClient.setQueryData<Task[]>(listKey, (old) =>
    old?.map((t) => (t.id === task.id && !isOlderTask(task, t) ? mergeTask(t, task) : t)),
  );
  queryClient.setQueryData<TaskDetail>(detailKey, (old) =>
    old && !isOlderTask(task, old.task) ? { ...old, task: mergeTask(old.task, task) } : old,
  );
}

/**
 * While a project page is open: join its room and apply teammates' changes to the cached board
 * and task panel. `cacheProjectId` is the id used in this page's query keys; `projectId` is the
 * project's database id (the room name), known once the project has loaded.
 */
export function useLiveProject(orgId: string | undefined, cacheProjectId: string | undefined, projectId: string | undefined) {
  const queryClient = useQueryClient();

  useEffect(() => {
    const socket = getSocket();
    if (!socket || !orgId || !cacheProjectId || !projectId) return;

    const listKey = projectTasksQueryKey(orgId, cacheProjectId);
    const detailKey = (taskId: string) => taskQueryKey(orgId, taskId);
    const mine = (payload: { projectId?: string }) => payload.projectId === projectId;

    const join = () => socket.emit('project:join', projectId, () => {});
    let joinedBefore = false;
    const onConnect = () => {
      join();
      // Back after a drop: reload what's on screen (board, open task, its GitHub block) once.
      if (joinedBefore) void queryClient.invalidateQueries({ queryKey: ['organizations', orgId, 'tasks'] });
      joinedBefore = true;
    };

    const onCreated = (p: { projectId: string }) => {
      if (mine(p)) void queryClient.invalidateQueries({ queryKey: listKey, exact: true });
    };
    const onUpdated = (p: { projectId: string; task: PublicTask; renumbered: boolean }) => {
      if (!mine(p)) return;
      if (p.renumbered) void queryClient.invalidateQueries({ queryKey: listKey, exact: true });
      applyTaskUpdate(queryClient, listKey, detailKey(p.task.id), p.task);
    };
    const onDeleted = (p: { projectId: string; taskId: string }) => {
      if (!mine(p)) return;
      queryClient.setQueryData<Task[]>(listKey, (old) => old?.filter((t) => t.id !== p.taskId));
      queryClient.removeQueries({ queryKey: detailKey(p.taskId), exact: true });
    };
    const onComment = (p: { projectId: string; taskId: string }) => {
      if (!mine(p)) return;
      // Our own change to this task is saving: reloading now would briefly undo it on screen.
      // Its success reloads the task anyway.
      if (queryClient.isMutating({ predicate: (m) => isTaskMutation(m, p.taskId) }) > 0) return;
      void queryClient.invalidateQueries({ queryKey: detailKey(p.taskId), exact: true });
    };
    const onGithub = (p: { projectId: string; taskIds: string[] }) => {
      if (!mine(p)) return;
      for (const taskId of p.taskIds) {
        void queryClient.invalidateQueries({ queryKey: ['organizations', orgId, 'tasks', taskId, 'github'], exact: true });
      }
    };

    socket.on('connect', onConnect);
    socket.on('task:created', onCreated);
    socket.on('task:updated', onUpdated);
    socket.on('task:deleted', onDeleted);
    socket.on('comment:created', onComment);
    socket.on('comment:updated', onComment);
    socket.on('comment:deleted', onComment);
    socket.on('github:changed', onGithub);
    socket.on('activity:created', onComment); // a history line: reload that task, like a comment
    if (socket.connected) {
      join();
      joinedBefore = true;
    }

    return () => {
      socket.emit('project:leave', projectId);
      socket.off('connect', onConnect);
      socket.off('task:created', onCreated);
      socket.off('task:updated', onUpdated);
      socket.off('task:deleted', onDeleted);
      socket.off('comment:created', onComment);
      socket.off('comment:updated', onComment);
      socket.off('comment:deleted', onComment);
      socket.off('github:changed', onGithub);
      socket.off('activity:created', onComment);
    };
  }, [orgId, cacheProjectId, projectId, queryClient]);
}
