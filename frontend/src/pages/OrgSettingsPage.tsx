import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/PageHeader';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldError } from '@/components/FieldError';
import { FormError } from '@/components/FormError';
import { GithubConnectionCard } from '@/components/GithubConnectionCard';
import { LeaveOrganizationCard } from '@/components/LeaveOrganizationCard';
import { useAuth } from '@/hooks/useAuth';
import { useCurrentOrg } from '@/hooks/useCurrentOrg';
import { useUpdateOrganization } from '@/hooks/useOrganizations';
import { canManageOrg, ROLE_LABELS } from '@/lib/permissions';
import { organizationSchema, type OrganizationFormValues } from '@/lib/validation';
import { getErrorMessage } from '@/lib/errors';
import { applyServerFieldErrors } from '@/lib/serverErrors';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export function OrgSettingsPage() {
  const { org, orgId } = useCurrentOrg();
  const { user } = useAuth();
  const updateMutation = useUpdateOrganization(orgId!);
  const [formError, setFormError] = useState<string | null>(null);
  const canEdit = canManageOrg(org?.role);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty },
  } = useForm<OrganizationFormValues>({
    resolver: zodResolver(organizationSchema),
    defaultValues: { name: org?.name ?? '' },
  });

  // Keep the form in step when switching organizations.
  useEffect(() => {
    if (org) reset({ name: org.name });
  }, [org, reset]);

  if (!org) return null; // OrgRoute shows loading and errors

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const updated = await updateMutation.mutateAsync(values);
      reset({ name: updated.name });
      toast.success('Organization renamed');
    } catch (err) {
      if (!applyServerFieldErrors(err, setError, ['name'])) setFormError(getErrorMessage(err));
    }
  });

  const isSaving = updateMutation.isPending;

  return (
    <div className="stagger-in mx-auto flex w-full max-w-3xl flex-col gap-6 sm:gap-8">
      <PageHeader
        title="Organization settings"
        description={
          <>
            Details for {org.name}. Your own name, theme and password are in{' '}
            <Link to="/app/settings/profile" className="font-medium text-primary hover:underline">
              My profile
            </Link>
            .
          </>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>General</CardTitle>
          <CardDescription>
            {canEdit ? 'Change how your organization appears to members.' : 'Only owners and admins can change these settings.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {canEdit ? (
            <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
              <FormError message={formError} />
              <div className="flex flex-col gap-2">
                <Label htmlFor="org-settings-name">Organization name</Label>
                <Input
                  id="org-settings-name"
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? 'org-settings-name-error' : undefined}
                  {...register('name')}
                />
                <FieldError id="org-settings-name-error" message={errors.name?.message} />
              </div>
              <div>
                <Button type="submit" disabled={isSaving || !isDirty}>
                  {isSaving && <Loader2 className="animate-spin" />}
                  {isSaving ? 'Saving…' : 'Save changes'}
                </Button>
              </div>
            </form>
          ) : (
            <dl className="grid gap-1 text-sm">
              <dt className="text-muted-foreground">Organization name</dt>
              <dd className="font-medium">{org.name}</dd>
            </dl>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-3 text-sm">
            <dt className="text-muted-foreground">Your role</dt>
            <dd>
              <Badge variant="secondary">{ROLE_LABELS[org.role]}</Badge>
            </dd>
            <dt className="text-muted-foreground">URL name</dt>
            <dd className="font-mono text-xs leading-5">{org.slug}</dd>
            <dt className="text-muted-foreground">Created</dt>
            <dd>{dateFormat.format(new Date(org.createdAt))}</dd>
          </dl>
        </CardContent>
      </Card>

      <GithubConnectionCard org={org} />

      {user && <LeaveOrganizationCard org={org} userId={user.id} />}
    </div>
  );
}
