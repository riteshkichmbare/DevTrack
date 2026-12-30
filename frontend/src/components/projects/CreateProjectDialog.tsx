import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { FieldError } from '@/components/FieldError';
import { FormError } from '@/components/FormError';
import { PersonAvatar } from '@/components/PersonAvatar';
import { useAuth } from '@/hooks/useAuth';
import { useOrgMembers } from '@/hooks/useOrgMembers';
import { useCreateProject } from '@/hooks/useProjects';
import { getErrorMessage } from '@/lib/errors';
import { ROLE_LABELS } from '@/lib/permissions';
import { NO_LEAD, createProjectSchema, toLeadId, type CreateProjectFormValues } from '@/lib/projectValidation';
import { applyServerFieldErrors } from '@/lib/serverErrors';
import { ApiRequestError } from '@/services/api';
import { suggestProjectKey } from '@/services/projects';
import { useCurrentOrg } from '@/hooks/useCurrentOrg';
import { projectPath } from '@/lib/paths';

type Props = { orgId: string; open: boolean; onOpenChange: (open: boolean) => void };

export function CreateProjectDialog({ orgId, open, onOpenChange }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>Projects hold your team's tasks. You can change everything except the key later.</DialogDescription>
        </DialogHeader>
        {open && <CreateProjectForm orgId={orgId} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function CreateProjectForm({ orgId, onDone }: { orgId: string; onDone: () => void }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const members = useOrgMembers(orgId);
  const { orgSlug } = useCurrentOrg();
  const createMutation = useCreateProject(orgId);
  const [formError, setFormError] = useState<string | null>(null);
  // Once the user types their own key, stop replacing it with suggestions.
  const keyEditedByUser = useRef(false);

  const {
    register,
    handleSubmit,
    control,
    setValue,
    setError,
    formState: { errors },
  } = useForm<CreateProjectFormValues>({
    resolver: zodResolver(createProjectSchema),
    defaultValues: { name: '', key: '', description: '', leadId: NO_LEAD, memberIds: [] },
    mode: 'onTouched',
  });

  // Suggest a free key from the name, 400ms after the user stops typing.
  const name = useWatch({ control, name: 'name' });
  const key = useWatch({ control, name: 'key' });
  useEffect(() => {
    if (keyEditedByUser.current || name.trim().length < 2) return;
    const timer = setTimeout(() => {
      suggestProjectKey(orgId, name.trim())
        .then((key) => {
          if (!keyEditedByUser.current) setValue('key', key, { shouldValidate: true });
        })
        .catch(() => undefined); // the user can still type a key
    }, 400);
    return () => clearTimeout(timer);
  }, [name, orgId, setValue]);

  const others = (members.data ?? []).filter((m) => m.userId !== user?.id);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const project = await createMutation.mutateAsync({
        name: values.name,
        key: values.key,
        description: values.description || undefined,
        leadId: toLeadId(values.leadId),
        memberIds: values.memberIds,
      });
      toast.success(`Created ${project.name}`);
      onDone();
      navigate(projectPath(orgSlug, project.key));
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 409) {
        setError('key', { type: 'server', message: err.message });
        return;
      }
      if (!applyServerFieldErrors(err, setError, ['name', 'key', 'description'])) setFormError(getErrorMessage(err));
    }
  });

  const isSaving = createMutation.isPending;

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <FormError message={formError} />

      <div className="grid grid-cols-[1fr_7rem] gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="project-name">Name</Label>
          <Input
            id="project-name"
            autoFocus
            placeholder="DevTrack Mobile"
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? 'project-name-error' : undefined}
            {...register('name')}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="project-key">Key</Label>
          <Input
            id="project-key"
            placeholder="DM"
            className="font-mono uppercase"
            maxLength={6}
            aria-invalid={Boolean(errors.key)}
            aria-describedby={errors.key ? 'project-key-error' : 'project-key-hint'}
            {...register('key', {
              onChange: () => {
                keyEditedByUser.current = true;
              },
            })}
          />
        </div>
        <div className="col-span-2 -mt-2">
          <FieldError id="project-name-error" message={errors.name?.message} />
          {errors.key ? (
            <FieldError id="project-key-error" message={errors.key.message} />
          ) : (
            <p id="project-key-hint" className="text-xs text-muted-foreground">
              Tasks will be numbered like <span className="font-mono">{(key || 'KEY').toUpperCase()}-1</span>. The key
              cannot be changed later.
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="project-description">
          Description <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Textarea id="project-description" rows={3} placeholder="What is this project about?" {...register('description')} />
        <FieldError id="project-description-error" message={errors.description?.message} />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="project-lead">Lead</Label>
        <Controller
          control={control}
          name="leadId"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger id="project-lead" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_LEAD}>No lead</SelectItem>
                {(members.data ?? []).map((m) => (
                  <SelectItem key={m.userId} value={m.userId}>
                    {m.name} · {ROLE_LABELS[m.role]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        <p className="text-xs text-muted-foreground">A project manager who leads a project can manage it.</p>
      </div>

      {others.length > 0 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">
            Members <span className="font-normal text-muted-foreground">(you are added automatically)</span>
          </legend>
          <Controller
            control={control}
            name="memberIds"
            render={({ field }) => (
              <div className="flex max-h-44 flex-col gap-1 overflow-y-auto rounded-md border p-2">
                {others.map((m) => {
                  const checked = field.value.includes(m.userId);
                  return (
                    <label key={m.userId} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-accent">
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={checked}
                        onChange={() =>
                          field.onChange(checked ? field.value.filter((id) => id !== m.userId) : [...field.value, m.userId])
                        }
                      />
                      <PersonAvatar name={m.name} avatarUrl={m.avatarUrl} size="sm" />
                      <span className="flex-1 truncate text-sm">{m.name}</span>
                      <span className="text-xs text-muted-foreground">{ROLE_LABELS[m.role]}</span>
                    </label>
                  );
                })}
              </div>
            )}
          />
        </fieldset>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSaving}>
          {isSaving && <Loader2 className="animate-spin" />}
          {isSaving ? 'Creating…' : 'Create project'}
        </Button>
      </DialogFooter>
    </form>
  );
}
