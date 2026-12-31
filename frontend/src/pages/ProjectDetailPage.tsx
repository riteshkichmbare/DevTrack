import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useProjectIdParam } from '@/components/ProjectKeyRoute';
import { boardPath, orgPath } from '@/lib/paths';
import { Archive, ArrowLeft, Crown, FolderKanban, FolderX, Megaphone } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FormError } from '@/components/FormError';
import { ProjectDetailSkeleton } from '@/components/PageSkeletons';
import { PersonAvatar } from '@/components/PersonAvatar';
import { ProjectInsights } from '@/components/charts/ProjectInsights';
import { SendAnnouncementDialog } from '@/components/SendAnnouncementDialog';
import { ProjectMembersPanel } from '@/components/projects/ProjectMembersPanel';
import { ProjectSettingsCard } from '@/components/projects/ProjectSettingsCard';
import { useCurrentOrg } from '@/hooks/useCurrentOrg';
import { useProject } from '@/hooks/useProjects';
import { getErrorMessage } from '@/lib/errors';
import { canDeleteProject } from '@/lib/permissions';
import { ApiRequestError } from '@/services/api';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export function ProjectDetailPage() {
  const { org, orgId, orgSlug } = useCurrentOrg();
  const projectId = useProjectIdParam();
  const { data: project, isLoading, error } = useProject(orgId!, projectId);
  const [announceOpen, setAnnounceOpen] = useState(false);
  const backLink = orgPath(orgSlug, 'projects');

  if (!org || isLoading) return <ProjectDetailSkeleton />;

  if (error instanceof ApiRequestError && error.status === 404) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-20 text-center">
        <FolderX className="size-10 text-muted-foreground" />
        <h1 className="text-xl font-semibold">Project not found</h1>
        <p className="text-sm text-muted-foreground">It may have been deleted, or it belongs to another organization.</p>
        <Button asChild>
          <Link to={backLink}>Back to projects</Link>
        </Button>
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="mx-auto max-w-md p-8">
        <FormError message={getErrorMessage(error)} />
      </div>
    );
  }

  const archived = project.status === 'archived';

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <Link to={backLink} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Projects
      </Link>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary" className="font-mono">
            {project.key}
          </Badge>
          {archived && (
            <Badge variant="outline" className="gap-1">
              <Archive className="size-3" /> Archived
            </Badge>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold tracking-tight">{project.name}</h1>
          <div className="flex flex-wrap gap-2">
            {project.canManage && !archived && (
              <Button variant="outline" onClick={() => setAnnounceOpen(true)}>
                <Megaphone />
                Send announcement
              </Button>
            )}
            <Button asChild>
              <Link to={boardPath(orgSlug, project.key)}>
                <FolderKanban />
                Open board
              </Link>
            </Button>
          </div>
        </div>
        {project.description && <p className="max-w-3xl whitespace-pre-line text-muted-foreground">{project.description}</p>}
      </div>

      {archived && (
        <div role="status" className="flex items-center gap-2 rounded-lg border bg-muted/60 px-4 py-3 text-sm">
          <Archive className="size-4 shrink-0" />
          This project was archived{project.archivedAt ? ` on ${dateFormat.format(new Date(project.archivedAt))}` : ''} and
          is read-only.
        </div>
      )}

      <ProjectInsights orgId={orgId!} projectId={project.id} />

      <div className="stagger-in grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="flex flex-col gap-6">
          <ProjectMembersPanel orgId={orgId!} project={project} />
          {project.canManage && (
            <ProjectSettingsCard orgId={orgId!} project={project} canDelete={canDeleteProject(org.role)} />
          )}
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">Details</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 text-sm">
              <div>
                <dt className="text-muted-foreground">Lead</dt>
                <dd className="mt-1">
                  {project.lead ? (
                    <span className="flex items-center gap-2 font-medium">
                      <PersonAvatar name={project.lead.name} avatarUrl={project.lead.avatarUrl} size="sm" />
                      {project.lead.name}
                      <Crown className="size-3.5 text-amber-600" />
                    </span>
                  ) : (
                    <span className="text-muted-foreground">No lead</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Task keys</dt>
                <dd className="mt-1 font-mono">{project.key}-1, {project.key}-2, …</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Created</dt>
                <dd className="mt-1">{dateFormat.format(new Date(project.createdAt))}</dd>
              </div>
              {!project.canManage && (
                <p className="rounded-md bg-muted/60 p-3 text-xs text-muted-foreground">
                  Only owners, admins and the project lead can change this project.
                </p>
              )}
            </dl>
          </CardContent>
        </Card>
      </div>
      <SendAnnouncementDialog
        orgId={orgId!}
        projectId={project.id}
        audience={`the ${project.name} team`}
        open={announceOpen}
        onOpenChange={setAnnounceOpen}
      />
    </div>
  );
}
