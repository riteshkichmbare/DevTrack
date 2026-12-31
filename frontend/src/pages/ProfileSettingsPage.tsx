import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import {
  Bell,
  Building2,
  ChevronRight,
  CircleCheckBig,
  ListTodo,
  CalendarDays,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  Palette,
  ShieldCheck,
  Trash2,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ChangePasswordDialog } from '@/components/ChangePasswordDialog';
import { DeleteAccountDialog } from '@/components/DeleteAccountDialog';
import { EmailNotificationsCard } from '@/components/EmailNotificationsCard';
import { PersonalizationCard } from '@/components/PersonalizationCard';
import { FieldError } from '@/components/FieldError';
import { FormError } from '@/components/FormError';
import { useAuth, useLogout, useUpdateProfile } from '@/hooks/useAuth';
import { useOrganizations } from '@/hooks/useOrganizations';
import { useTaskSummaries } from '@/hooks/useTasks';
import { CountUp } from '@/components/CountUp';
import { Skeleton } from '@/components/ui/skeleton';
import { solidTone } from '@/lib/colors';
import { getLastOrgId } from '@/lib/lastOrg';
import { orgPath } from '@/lib/paths';
import { initials } from '@/lib/initials';
import { ROLE_LABELS } from '@/lib/permissions';
import { profileSchema, type ProfileFormValues } from '@/lib/validation';
import { getErrorMessage } from '@/lib/errors';
import * as authService from '@/services/auth';
import { applyServerFieldErrors } from '@/lib/serverErrors';
import { cn } from '@/lib/utils';
import type { User } from '@/types/auth';

const SECTIONS = [
  { id: 'profile', label: 'Profile', icon: UserRound },
  { id: 'personalization', label: 'Personalization', icon: Palette },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'security', label: 'Security', icon: ShieldCheck },
] as const satisfies readonly { id: string; label: string; icon: LucideIcon }[];
type SectionId = (typeof SECTIONS)[number]['id'];

const memberSince = new Intl.DateTimeFormat(undefined, {
  month: 'long',
  year: 'numeric',
});

/** My profile: who you are, how DevTrack looks for you (personalization), and account security, in one place. */
export function ProfileSettingsPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab');
  const requested = tab === 'appearance' ? 'personalization' : tab; // old links
  const section: SectionId = SECTIONS.some((s) => s.id === requested) ? (requested as SectionId) : 'profile';

  if (!user) return null;

  const open = (id: SectionId) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (id === 'profile') next.delete('tab');
        else next.set('tab', id);
        return next;
      },
      { replace: true },
    );

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <ProfileHeader user={user} />

      <div className="grid gap-6 md:grid-cols-[13rem_1fr] md:items-start">
        <nav aria-label="Profile sections" className="flex gap-1 overflow-x-auto md:sticky md:top-20 md:flex-col">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => open(id)}
              aria-current={section === id ? 'page' : undefined}
              className={cn(
                'flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                section === id
                  ? 'bg-primary-soft text-accent-foreground'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </button>
          ))}
        </nav>

        <div key={section} className="stagger-in flex min-w-0 flex-col gap-6">
          {section === 'profile' && (
            <>
              <PersonalDetailsCard user={user} />
              <OrganizationsCard />
            </>
          )}
          {section === 'personalization' && <PersonalizationCard />}
          {section === 'notifications' && <EmailNotificationsCard />}
          {section === 'security' && <SecurityCard email={user.email} hasPassword={user.hasPassword !== false} />}
        </div>
      </div>
    </div>
  );
}

/** Your organizations with your numbers in each (from the cached dashboard summaries). */
function useMyWork() {
  const { data: orgs, isLoading: orgsLoading } = useOrganizations();
  const summaries = useTaskSummaries((orgs ?? []).map((o) => o.id));
  const byOrg = new Map((orgs ?? []).map((o, i) => [o.id, summaries[i]?.data]));
  const loading = orgsLoading || summaries.some((s) => s.isLoading);
  const sum = (metric: 'assignedToMe' | 'completedThisWeek') =>
    [...byOrg.values()].reduce((total, s) => total + (s?.[metric] ?? 0), 0);
  return {
    orgs: orgs ?? [],
    byOrg,
    loading,
    totals: { orgs: orgs?.length ?? 0, assigned: sum('assignedToMe'), doneThisWeek: sum('completedThisWeek') },
  };
}

type Stat = { label: string; short?: string; value: number; icon: LucideIcon; tone: string };

/** A banner in the accent colour with a large avatar, the name, the basics and your numbers. */
function ProfileHeader({ user }: { user: User }) {
  const { totals, loading } = useMyWork();
  const stats: Stat[] = [
    { label: totals.orgs === 1 ? 'Organization' : 'Organizations', short: totals.orgs === 1 ? 'Org' : 'Orgs', value: totals.orgs, icon: Building2, tone: 'bg-primary-soft text-primary' },
    { label: 'Open for you', value: totals.assigned, icon: ListTodo, tone: 'bg-amber-50 text-amber-600 dark:bg-amber-400/10 dark:text-amber-300' },
    { label: 'Done this week', value: totals.doneThisWeek, icon: CircleCheckBig, tone: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-400/10 dark:text-emerald-300' },
  ];

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <div className="profile-banner relative h-28 md:h-36" aria-hidden>
        <div className="profile-banner-dots absolute inset-0" />
      </div>
      <div className="flex flex-col gap-5 px-5 pt-4 pb-5 sm:px-7 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-end">
          <Avatar className="profile-avatar -mt-16 size-24 shrink-0 rounded-full md:-mt-20 md:size-28">
            {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" />}
            <AvatarFallback className="bg-primary-soft text-3xl font-bold text-accent-foreground">
              {initials(user.name)}
            </AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-col gap-1.5 sm:pb-1">
            <h1 className="truncate text-2xl font-bold md:text-3xl">{user.name}</h1>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
              <span className="flex min-w-0 items-center gap-1.5">
                <Mail className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{user.email}</span>
              </span>
              <span className="flex items-center gap-1.5">
                <CalendarDays className="size-4 shrink-0" aria-hidden />
                Member since {memberSince.format(new Date(user.createdAt))}
              </span>
            </div>
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-2 sm:gap-3 lg:w-auto">
          {stats.map(({ label, short, value, icon: Icon, tone }) => (
            <div key={label} className="flex min-w-0 flex-col gap-2 rounded-2xl border bg-background/60 p-3 lg:w-36">
              <span className={cn('grid size-8 place-items-center rounded-lg', tone)}>
                <Icon className="size-4" aria-hidden />
              </span>
              <dd className="text-2xl leading-none font-bold tabular-nums">
                {loading ? <Skeleton className="h-6 w-8" /> : <CountUp value={value} />}
              </dd>
              <dt className="text-xs leading-tight text-muted-foreground">
                {short ? (
                  <>
                    <span className="sm:hidden">{short}</span>
                    <span className="hidden sm:inline">{label}</span>
                  </>
                ) : (
                  label
                )}
              </dt>
            </div>
          ))}
        </dl>
      </div>
    </Card>
  );
}

function PersonalDetailsCard({ user }: { user: User }) {
  const updateMutation = useUpdateProfile();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    watch,
    formState: { errors, isDirty },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: user.name },
  });

  useEffect(() => reset({ name: user.name }), [user.name, reset]);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const updated = await updateMutation.mutateAsync(values);
      reset({ name: updated.name });
      toast.success('Profile updated');
    } catch (err) {
      if (!applyServerFieldErrors(err, setError, ['name'])) setFormError(getErrorMessage(err));
    }
  });

  const isSaving = updateMutation.isPending;
  const previewName = watch('name')?.trim() || user.name;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Personal details</CardTitle>
        <CardDescription>Your name is shown to members of your organizations.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
          <FormError message={formError} />
          <div className="flex items-center gap-3 rounded-2xl border border-dashed bg-muted/40 p-3" aria-live="polite">
            <Avatar className="size-10">
              {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" />}
              <AvatarFallback className="bg-primary-soft font-semibold text-accent-foreground">
                {initials(previewName)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{previewName}</p>
              <p className="text-xs text-muted-foreground">How teammates see you on cards, comments and the members list</p>
            </div>
            {isDirty && (
              <Badge variant="outline" className="shrink-0 border-amber-300 text-amber-700 dark:border-amber-400/40 dark:text-amber-300">
                Unsaved
              </Badge>
            )}
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="profile-name">Full name</Label>
              <Input
                id="profile-name"
                autoComplete="name"
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? 'profile-name-error' : undefined}
                {...register('name')}
              />
              <FieldError id="profile-name-error" message={errors.name?.message} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="profile-email">Email</Label>
              <Input id="profile-email" value={user.email} disabled readOnly aria-describedby="profile-email-hint" />
              <p id="profile-email-hint" className="text-xs text-muted-foreground">
                Email cannot be changed yet.
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t pt-5">
            {isDirty && (
              <Button type="button" variant="ghost" onClick={() => reset({ name: user.name })} disabled={isSaving}>
                Cancel
              </Button>
            )}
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

/** Where you are a member: your role, what is on your plate there, and which one is open now. */
function OrganizationsCard() {
  const { orgs, byOrg, loading } = useMyWork();
  const lastOrgId = getLastOrgId();
  if (orgs.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your organizations</CardTitle>
        <CardDescription>Teams you belong to, your role, and what is waiting for you in each.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col divide-y">
          {orgs.map((org) => {
            const summary = byOrg.get(org.id);
            return (
              <li key={org.id}>
                <Link
                  to={orgPath(org.slug)}
                  className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-muted"
                >
                  <span
                    className={cn(
                      'grid size-10 shrink-0 place-items-center rounded-xl text-sm font-bold text-white',
                      solidTone(org.slug),
                    )}
                    aria-hidden
                  >
                    {org.name.trim().charAt(0).toUpperCase()}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-medium">{org.name}</span>
                      {org.id === lastOrgId && (
                        <Badge variant="outline" className="shrink-0 text-[11px]">
                          Current
                        </Badge>
                      )}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {loading && !summary ? (
                        <Skeleton className="mt-1 h-3 w-40" />
                      ) : summary ? (
                        <>
                          {summary.assignedToMe} open for you · {summary.completedThisWeek} done this week
                          {summary.overdue > 0 && <span className="text-rose-600 dark:text-rose-400"> · {summary.overdue} overdue</span>}
                        </>
                      ) : (
                        'Open the dashboard'
                      )}
                    </span>
                  </span>
                  <Badge variant="secondary">{ROLE_LABELS[org.role]}</Badge>
                  <ChevronRight
                    className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

function SecurityCard({ email, hasPassword }: { email: string; hasPassword: boolean }) {
  const logoutMutation = useLogout();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  // Google-only accounts have no current password to confirm: email them a link to set one.
  const sendLink = useMutation({
    mutationFn: () => authService.forgotPassword(email),
    onSuccess: () => toast.success('Check your inbox', { description: `We sent a link to set a password to ${email}.` }),
    onError: (err) => toast.error(getErrorMessage(err)),
  });
  const navigate = useNavigate();

  const logOut = () =>
    logoutMutation.mutate(undefined, {
      onSuccess: () => toast.success('Logged out'),
      onSettled: () => navigate('/login', { replace: true }),
    });

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Security</CardTitle>
          <CardDescription>Keep your account safe.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col divide-y">
          <div className="flex flex-wrap items-center gap-4 pb-5">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
              <KeyRound className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium">Password</p>
              <p className="text-sm text-muted-foreground">
                {hasPassword
                  ? 'Change it any time. You will need your current password.'
                  : 'You sign in with Google. Set a password to also log in with your email.'}
              </p>
            </div>
            {hasPassword ? (
              <Button variant="outline" onClick={() => setPasswordOpen(true)}>
                Change password
              </Button>
            ) : (
              <Button variant="outline" onClick={() => sendLink.mutate()} disabled={sendLink.isPending}>
                {sendLink.isPending && <Loader2 className="animate-spin" />}
                Email me a link
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-4 pt-5">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
              <LogOut className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium">Log out</p>
              <p className="text-sm text-muted-foreground">End your session on this device.</p>
            </div>
            <Button variant="outline" onClick={logOut} disabled={logoutMutation.isPending}>
              {logoutMutation.isPending && <Loader2 className="animate-spin" />}
              Log out
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="ring-destructive/25">
        <CardHeader>
          <CardTitle className="text-destructive">Danger zone</CardTitle>
          <CardDescription>Actions here are permanent.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-destructive/10 text-destructive">
            <Trash2 className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-medium">Delete account</p>
            <p className="text-sm text-muted-foreground">
              Remove your account and leave every organization. This cannot be undone.
            </p>
          </div>
          <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
            Delete account
          </Button>
        </CardContent>
        <DeleteAccountDialog email={email} hasPassword={hasPassword} open={deleteOpen} onOpenChange={setDeleteOpen} />
        <ChangePasswordDialog open={passwordOpen} onOpenChange={setPasswordOpen} />
      </Card>
    </>
  );
}
