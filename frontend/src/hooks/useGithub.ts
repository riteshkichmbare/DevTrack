import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as githubService from '@/services/github';

export const githubQueryKey = (orgId: string) => ['organizations', orgId, 'github'] as const;

/** The organization's GitHub connection and repositories. */
export function useGithubConnection(orgId: string | undefined) {
  return useQuery({
    queryKey: githubQueryKey(orgId ?? ''),
    queryFn: () => githubService.getGithubConnection(orgId!),
    enabled: Boolean(orgId),
  });
}

/** Gets the install URL and sends the browser to GitHub. */
export function useStartGithubInstall(orgId: string) {
  return useMutation({
    mutationFn: () => githubService.startGithubInstall(orgId),
    onSuccess: (url) => {
      window.location.assign(url);
    },
  });
}

export function useDisconnectGithub(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (installationId: number) => githubService.disconnectGithub(orgId, installationId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: githubQueryKey(orgId) }),
  });
}

/** The pull requests and commits linked to one task. Refreshes every minute while open. */
export function useTaskGithubActivity(orgId: string, taskId: string) {
  return useQuery({
    queryKey: ['organizations', orgId, 'tasks', taskId, 'github'] as const,
    queryFn: () => githubService.getTaskGithubActivity(orgId, taskId),
    refetchInterval: 60_000,
  });
}
