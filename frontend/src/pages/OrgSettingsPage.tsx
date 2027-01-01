import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Building2,
  CalendarDays,
  ChevronRight,
  Compass,
  FolderKanban,
  Info,
  Link2,
  Loader2,
  ShieldCheck,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { useMembers } from '@/hooks/useMembers';
import { useProjects } from '@/hooks/useProjects';
import { orgPath } from '@/lib/paths';
import { canManageOrg, ROLE_LABELS } from '@/lib/permissions';
import { organizationSchema, type OrganizationFormValues } from '@/lib/validation';
import { getErrorMessage } from '@/lib/errors';
import { applyServerFieldErrors } from '@/lib/serverErrors';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' });

export function OrgSettingsPage() {
  const { org, orgId } = useCurrentOrg();
  const { user } = useAuth();
  const updateMutation = useUpdateOrganization(orgId!);
  const [formError, setFormError] = useState<string | null>(null);
  const canEdit = canManageOrg(org?.role);
  const { data: members } = useMembers(orgId);
  const { data: projects } = useProjects(orgId!, { status: 'active', mine: false });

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

  const memberCount = members?.length;
  const projectCount = projects?.length;
  const initial = org.name.trim().charAt(0).toUpperCase() || '?';

  return (
    <div className="stagger-in mx-auto flex max-w-6xl flex-col gap-5">
      {/* Banner: who this organization is, with quick numbers. */}
      <section className="org-hero relative overflow-hidden rounded-xl border bg-card p-5 shadow-card sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-primary text-2xl font-semibold text-primary-foreground shadow-sm">
              {initial}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-[1.45rem] font-semibold">{org.name}</h1>
                <Badge variant="secondary">{ROLE_LABELS[org.role]}</Badge>
              </div>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Organization settings. Your own name, theme and password are in{' '}
                <Link to="/app/settings/profile" className="font-medium text-primary hover:underline">
                  My profile
                </Link>
                .
              </p>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:w-[26rem]">
            <StatTile icon={Users} label="Team members" value={memberCount} to={orgPath(org.slug, 'members')} />
            <StatTile icon={FolderKanban} label="Active projects" value={projectCount} to={orgPath(org.slug, 'projects')} />
            <StatTile icon={CalendarDays} label="Created" value={shortDate.format(new Date(org.createdAt))} />
          </div>
        </div>
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <div className="flex flex-col gap-5 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2.5">
                <IconTile icon={Building2} />
                General
              </CardTitle>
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
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Input
                        id="org-settings-name"
                        className="sm:flex-1"
                        aria-invalid={Boolean(errors.name)}
                        aria-describedby={errors.name ? 'org-settings-name-error' : undefined}
                        {...register('name')}
                      />
                      <Button type="submit" disabled={isSaving || !isDirty}>
                        {isSaving && <Loader2 className="animate-spin" />}
                        {isSaving ? 'Saving…' : 'Save changes'}
                      </Button>
                    </div>
                    <FieldError id="org-settings-name-error" message={errors.name?.message} />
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

          <GithubConnectionCard org={org} />

          {user && <LeaveOrganizationCard org={org} userId={user.id} className="border-destructive/30" />}
        </div>

        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2.5">
                <IconTile icon={Info} />
                Details
              </CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="flex flex-col divide-y rounded-lg border text-sm">
                <DetailRow icon={ShieldCheck} label="Your role">
                  <Badge variant="secondary">{ROLE_LABELS[org.role]}</Badge>
                </DetailRow>
                <DetailRow icon={Link2} label="URL name">
                  <span className="font-mono text-xs">{org.slug}</span>
                </DetailRow>
                <DetailRow icon={CalendarDays} label="Created">
                  {dateFormat.format(new Date(org.createdAt))}
                </DetailRow>
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2.5">
                <IconTile icon={Compass} />
                Shortcuts
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-1.5">
              <Shortcut to={orgPath(org.slug, 'members')} icon={Users} label="Team members and invitations" />
              <Shortcut to={orgPath(org.slug, 'projects')} icon={FolderKanban} label="Projects" />
              <Shortcut to="/app/settings/profile" icon={UserRound} label="My profile" />
            </CardContent>
          </Card>

        </div>
      </div>
    </div>
  );
}

function IconTile({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="flex size-7 items-center justify-center rounded-md bg-primary-soft text-primary">
      <Icon className="size-4" aria-hidden />
    </span>
  );
}

function StatTile({ icon: Icon, label, value, to }: { icon: LucideIcon; label: string; value: number | string | undefined; to?: string }) {
  const body = (
    <>
      <Icon className="size-4 text-primary" aria-hidden />
      <span className="mt-2 block text-lg leading-tight font-semibold tabular-nums">{value ?? '–'}</span>
      <span className="block truncate text-xs text-muted-foreground">{label}</span>
    </>
  );
  const cls = 'rounded-lg border bg-background/70 p-3 backdrop-blur-sm';
  return to ? (
    <Link to={to} className={`${cls} transition-colors hover:border-primary/40`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function DetailRow({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2.5">
      <dt className="flex items-center gap-2 text-muted-foreground">
        <Icon className="size-4" aria-hidden />
        {label}
      </dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}

function Shortcut({ to, icon: Icon, label }: { to: string; icon: LucideIcon; label: string }) {
  return (
    <Link
      to={to}
      className="group flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors hover:border-primary/40 hover:bg-primary-soft"
    >
      <Icon className="size-4 text-muted-foreground group-hover:text-primary" aria-hidden />
      <span className="flex-1">{label}</span>
      <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}
