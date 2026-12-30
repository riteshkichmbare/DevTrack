import { useCurrentOrg } from '@/hooks/useCurrentOrg';
import { orgPath } from '@/lib/paths';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Archive, ArchiveRestore, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { FieldError } from '@/components/FieldError';
import { FormError } from '@/components/FormError';
import { useArchiveProject, useDeleteProject, useUpdateProject } from '@/hooks/useProjects';
import { getErrorMessage } from '@/lib/errors';
import { NO_LEAD, editProjectSchema, toLeadId, type EditProjectFormValues } from '@/lib/projectValidation';
import { applyServerFieldErrors } from '@/lib/serverErrors';
import type { Project } from '@/types/project';

type Props = { orgId: string; project: Project; canDelete: boolean };

/** Shown only to people who can manage the project (project.canManage). */
export function ProjectSettingsCard({ orgId, project, canDelete }: Props) {
  return (
    <div className="flex flex-col gap-6">
      {project.status === 'active' && <EditProjectForm orgId={orgId} project={project} />}
      <DangerZone orgId={orgId} project={project} canDelete={canDelete} />
    </div>
  );
}

function EditProjectForm({ orgId, project }: { orgId: string; project: Project }) {
  const updateMutation = useUpdateProject(orgId, project.id);
  const [formError, setFormError] = useState<string | null>(null);

  const values = (p: Project): EditProjectFormValues => ({
    name: p.name,
    description: p.description,
    leadId: p.lead?.userId ?? NO_LEAD,
  });

  const {
    register,
    handleSubmit,
    control,
    reset,
    setError,
    formState: { errors, isDirty },
  } = useForm<EditProjectFormValues>({ resolver: zodResolver(editProjectSchema), defaultValues: values(project) });

  useEffect(() => {
    reset(values(project));
  }, [project, reset]);

  const onSubmit = handleSubmit(async (form) => {
    setFormError(null);
    try {
      await updateMutation.mutateAsync({ name: form.name, description: form.description, leadId: toLeadId(form.leadId) });
      toast.success('Project updated');
    } catch (err) {
      if (!applyServerFieldErrors(err, setError, ['name', 'description'])) setFormError(getErrorMessage(err));
    }
  });

  const isSaving = updateMutation.isPending;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Settings</CardTitle>
        <CardDescription>
          The key <span className="font-mono">{project.key}</span> cannot be changed.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <FormError message={formError} />
          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-project-name">Name</Label>
            <Input id="edit-project-name" aria-invalid={Boolean(errors.name)} {...register('name')} />
            <FieldError id="edit-project-name-error" message={errors.name?.message} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-project-description">Description</Label>
            <Textarea id="edit-project-description" rows={3} {...register('description')} />
            <FieldError id="edit-project-description-error" message={errors.description?.message} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-project-lead">Lead</Label>
            <Controller
              control={control}
              name="leadId"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="edit-project-lead" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_LEAD}>No lead</SelectItem>
                    {project.members.map((m) => (
                      <SelectItem key={m.userId} value={m.userId}>
                        {m.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            <p className="text-xs text-muted-foreground">Choose from the project's members.</p>
          </div>
          <div>
            <Button type="submit" disabled={isSaving || !isDirty}>
              {isSaving && <Loader2 className="animate-spin" />}
              {isSaving ? 'Saving…' : 'Save changes'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function DangerZone({ orgId, project, canDelete }: Props) {
  const navigate = useNavigate();
  const { orgSlug } = useCurrentOrg();
  const archiveMutation = useArchiveProject(orgId, project.id);
  const deleteMutation = useDeleteProject(orgId, project.id);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const archived = project.status === 'archived';

  const toggleArchive = async () => {
    try {
      await archiveMutation.mutateAsync(!archived);
      toast.success(archived ? 'Project restored' : 'Project archived');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const confirmDelete = async () => {
    try {
      await deleteMutation.mutateAsync();
      toast.success(`Deleted ${project.name}`);
      navigate(orgPath(orgSlug, 'projects'), { replace: true });
    } catch (err) {
      toast.error(getErrorMessage(err));
      setConfirmOpen(false);
    }
  };

  return (
    <Card className="border-destructive/30">
      <CardHeader>
        <CardTitle>{archived ? 'Archived project' : 'Archive'}</CardTitle>
        <CardDescription>
          {archived
            ? 'Restore the project to make changes again. Deleting is permanent.'
            : 'Archiving hides the project from the main list and makes it read-only. You can restore it any time.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={toggleArchive} disabled={archiveMutation.isPending}>
          {archiveMutation.isPending ? <Loader2 className="animate-spin" /> : archived ? <ArchiveRestore /> : <Archive />}
          {archived ? 'Restore project' : 'Archive project'}
        </Button>
        {archived && canDelete && (
          <Button variant="destructive" onClick={() => setConfirmOpen(true)}>
            <Trash2 /> Delete project
          </Button>
        )}
      </CardContent>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {project.name}?</DialogTitle>
            <DialogDescription>
              This permanently deletes the project <span className="font-mono">{project.key}</span>. It cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={deleteMutation.isPending}>
              {deleteMutation.isPending && <Loader2 className="animate-spin" />}
              Delete forever
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
