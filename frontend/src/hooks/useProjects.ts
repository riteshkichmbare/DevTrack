import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as projectService from '@/services/projects';
import type { CreateProjectInput, Project, ProjectListFilter, UpdateProjectInput } from '@/types/project';

/** ['organizations', orgId, 'projects', ...]: lives under the organization, so switching orgs never mixes data. */
export const projectsQueryKey = (orgId: string) => ['organizations', orgId, 'projects'] as const;
export const projectListQueryKey = (orgId: string, filter: ProjectListFilter) =>
  [...projectsQueryKey(orgId), 'list', filter] as const;
export const projectQueryKey = (orgId: string, projectId: string) =>
  [...projectsQueryKey(orgId), 'detail', projectId] as const;

export function useProjects(orgId: string, filter: ProjectListFilter) {
  return useQuery({
    queryKey: projectListQueryKey(orgId, filter),
    queryFn: () => projectService.listProjects(orgId, filter),
    enabled: !!orgId,
  });
}

/** One project (404 when it is not in this organization). */
export function useProject(orgId: string, projectId: string | undefined) {
  return useQuery({
    queryKey: projectQueryKey(orgId, projectId ?? ''),
    queryFn: () => projectService.getProject(orgId, projectId!),
    enabled: Boolean(projectId),
    retry: false,
  });
}

/** After any change: store the fresh project and refetch the lists (it may move between tabs). */
function useProjectChanged(orgId: string) {
  const queryClient = useQueryClient();
  return (project: Project) => {
    queryClient.setQueryData(projectQueryKey(orgId, project.id), project);
    void queryClient.invalidateQueries({ queryKey: [...projectsQueryKey(orgId), 'list'] });
  };
}

export function useCreateProject(orgId: string) {
  const onChanged = useProjectChanged(orgId);
  return useMutation({
    mutationFn: (input: CreateProjectInput) => projectService.createProject(orgId, input),
    onSuccess: onChanged,
  });
}

export function useUpdateProject(orgId: string, projectId: string) {
  const onChanged = useProjectChanged(orgId);
  return useMutation({
    mutationFn: (input: UpdateProjectInput) => projectService.updateProject(orgId, projectId, input),
    onSuccess: onChanged,
  });
}

export function useArchiveProject(orgId: string, projectId: string) {
  const onChanged = useProjectChanged(orgId);
  return useMutation({
    mutationFn: (archive: boolean) =>
      archive ? projectService.archiveProject(orgId, projectId) : projectService.restoreProject(orgId, projectId),
    onSuccess: onChanged,
  });
}

export function useDeleteProject(orgId: string, projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => projectService.deleteProject(orgId, projectId),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: projectQueryKey(orgId, projectId) });
      void queryClient.invalidateQueries({ queryKey: [...projectsQueryKey(orgId), 'list'] });
    },
  });
}

export function useProjectMembers(orgId: string, projectId: string) {
  const onChanged = useProjectChanged(orgId);
  const add = useMutation({
    mutationFn: (userId: string) => projectService.addProjectMember(orgId, projectId, userId),
    onSuccess: onChanged,
  });
  const remove = useMutation({
    mutationFn: (userId: string) => projectService.removeProjectMember(orgId, projectId, userId),
    onSuccess: onChanged,
  });
  return { add, remove };
}
