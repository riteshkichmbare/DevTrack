import { useMemo, useState } from 'react';
import { FolderKanban, Plus, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ProjectGridSkeleton } from '@/components/PageSkeletons';
import { FormError } from '@/components/FormError';
import { CreateProjectDialog } from '@/components/projects/CreateProjectDialog';
import { ProjectCard, type ProjectCardStats } from '@/components/projects/ProjectCard';
import { PageHeader } from '@/components/PageHeader';
import { useTaskInsights, useTaskSummary } from '@/hooks/useTasks';
import { useCurrentOrg } from '@/hooks/useCurrentOrg';
import { useProjects } from '@/hooks/useProjects';
import { getErrorMessage } from '@/lib/errors';
import { canCreateProject } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import type { ProjectStatus } from '@/types/project';

const TABS: { value: ProjectStatus; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'archived', label: 'Archived' },
];

export function ProjectsPage() {
  const { org, orgId } = useCurrentOrg();
  const [status, setStatus] = useState<ProjectStatus>('active');
  const [mine, setMine] = useState(false);
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  const projects = useProjects(orgId!, { status, mine });
  // The dashboard loads these too, so they usually come straight from the cache.
  const insights = useTaskInsights(orgId!);
  const summary = useTaskSummary(orgId!);
  const stats = useMemo(() => {
    const map = new Map<string, ProjectCardStats>();
    for (const p of insights.data?.projectCompletion ?? []) {
      const open = summary.data?.byProject.find((b) => b.projectId === p.projectId)?.open ?? p.total - p.completed;
      map.set(p.projectId, { total: p.total, completed: p.completed, open });
    }
    return map;
  }, [insights.data, summary.data]);
  const canCreate = canCreateProject(org?.role);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects.data ?? [];
    return (projects.data ?? []).filter((p) => p.name.toLowerCase().includes(q) || p.key.toLowerCase().includes(q));
  }, [projects.data, search]);

  if (!org) return null; // OrgRoute shows loading and errors

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 sm:gap-8">
      <PageHeader
        title="Projects"
        description={<>Everything <span className="text-foreground">{org.name}</span> is working on.</>}
        actions={
          canCreate && (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus /> New project
            </Button>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Project status" className="inline-flex rounded-lg border bg-muted/60 p-0.5">
          {TABS.map((tab) => (
            <button
              key={tab.value}
              role="tab"
              aria-selected={status === tab.value}
              onClick={() => setStatus(tab.value)}
              className={cn(
                'rounded-[5px] px-3 py-1 text-sm font-medium transition-colors',
                status === tab.value ? 'bg-card text-foreground shadow-card' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-primary" checked={mine} onChange={(e) => setMine(e.target.checked)} />
          My projects
        </label>

        <div className="relative ml-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search by name or key"
            aria-label="Search projects"
            className="pl-8"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {projects.isLoading ? (
        <ProjectGridSkeleton count={3} />
      ) : projects.error ? (
        <FormError message={getErrorMessage(projects.error)} />
      ) : visible.length === 0 ? (
        <EmptyState
          filtered={Boolean(search.trim()) || mine}
          archived={status === 'archived'}
          canCreate={canCreate}
          onCreate={() => setCreateOpen(true)}
        />
      ) : (
        <div className="stagger-in grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((project) => (
            <ProjectCard key={project.id} orgId={orgId!} project={project} stats={stats.get(project.id)} />
          ))}
        </div>
      )}

      {canCreate && <CreateProjectDialog orgId={orgId!} open={createOpen} onOpenChange={setCreateOpen} />}
    </div>
  );
}

function EmptyState(props: { filtered: boolean; archived: boolean; canCreate: boolean; onCreate: () => void }) {
  const { title, text } = props.filtered
    ? { title: 'No matching projects', text: 'Try another search, or turn off "My projects".' }
    : props.archived
      ? { title: 'No archived projects', text: 'Finished projects you archive will appear here.' }
      : {
          title: 'No projects yet',
          text: props.canCreate
            ? 'Create your first project to start organizing your team’s work.'
            : 'When an owner, admin or project manager creates a project, it will appear here.',
        };

  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed bg-card/40 px-6 py-16 text-center">
      <span className="grid size-12 place-items-center rounded-xl border bg-card shadow-card">
        <FolderKanban className="size-5 text-muted-foreground" />
      </span>
      <h2 className="font-semibold">{title}</h2>
      <p className="max-w-sm text-sm text-muted-foreground">{text}</p>
      {props.canCreate && !props.filtered && !props.archived && (
        <Button onClick={props.onCreate} className="mt-2">
          <Plus /> New project
        </Button>
      )}
    </div>
  );
}
