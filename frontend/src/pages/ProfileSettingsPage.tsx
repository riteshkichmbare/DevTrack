import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Building2,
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
} from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DeleteAccountDialog } from "@/components/DeleteAccountDialog";
import { PersonalizationCard } from "@/components/PersonalizationCard";
import { FieldError } from "@/components/FieldError";
import { FormError } from "@/components/FormError";
import { useAuth, useLogout, useUpdateProfile } from "@/hooks/useAuth";
import { useOrganizations } from "@/hooks/useOrganizations";
import { initials } from "@/lib/initials";
import { ROLE_LABELS } from "@/lib/permissions";
import { profileSchema, type ProfileFormValues } from "@/lib/validation";
import { getErrorMessage } from "@/lib/errors";
import { applyServerFieldErrors } from "@/lib/serverErrors";
import { cn } from "@/lib/utils";
import type { User } from "@/types/auth";

const SECTIONS = [
  { id: "profile", label: "Profile", icon: UserRound },
  { id: "personalization", label: "Personalization", icon: Palette },
  { id: "security", label: "Security", icon: ShieldCheck },
] as const satisfies readonly { id: string; label: string; icon: LucideIcon }[];
type SectionId = (typeof SECTIONS)[number]["id"];

const memberSince = new Intl.DateTimeFormat(undefined, {
  month: "long",
  year: "numeric",
});

/** My profile: who you are, how DevTrack looks for you (personalization), and account security, in one place. */
export function ProfileSettingsPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab");
  const requested = tab === "appearance" ? "personalization" : tab; // old links
  const section: SectionId = SECTIONS.some((s) => s.id === requested)
    ? (requested as SectionId)
    : "profile";

  if (!user) return null;

  const open = (id: SectionId) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (id === "profile") next.delete("tab");
        else next.set("tab", id);
        return next;
      },
      { replace: true },
    );

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <ProfileHeader user={user} />

      <div className="grid gap-6 md:grid-cols-[13rem_1fr] md:items-start">
        <nav
          aria-label="Profile sections"
          className="flex gap-1 overflow-x-auto md:sticky md:top-20 md:flex-col"
        >
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => open(id)}
              aria-current={section === id ? "page" : undefined}
              className={cn(
                "flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                section === id
                  ? "bg-primary-soft text-accent-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </button>
          ))}
        </nav>

        <div className="flex min-w-0 flex-col gap-6">
          {section === "profile" && (
            <>
              <PersonalDetailsCard user={user} />
              <OrganizationsCard />
            </>
          )}
          {section === "personalization" && <PersonalizationCard />}
          {section === "security" && <SecurityCard email={user.email} />}
        </div>
      </div>
    </div>
  );
}

/** A banner in the accent colour with a large avatar, the name and the basics. */
function ProfileHeader({ user }: { user: User }) {
  return (
    <Card className="gap-0 py-0">
      <div className="profile-banner h-28 md:h-32" aria-hidden />
      <div className="flex flex-col gap-4 px-5 pt-4 pb-5 sm:flex-row sm:items-end sm:px-7">
        <Avatar className="-mt-16 size-24 shrink-0 rounded-full ring-4 ring-card md:-mt-[4.5rem] md:size-28">
          {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" />}
          <AvatarFallback className="bg-primary-soft text-3xl font-bold text-accent-foreground">
            {initials(user.name)}
          </AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:pb-1">
          <h1 className="truncate text-2xl font-bold md:text-3xl">
            {user.name}
          </h1>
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
      toast.success("Profile updated");
    } catch (err) {
      if (!applyServerFieldErrors(err, setError, ["name"]))
        setFormError(getErrorMessage(err));
    }
  });

  const isSaving = updateMutation.isPending;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Personal details</CardTitle>
        <CardDescription>
          Your name is shown to members of your organizations.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
          <FormError message={formError} />
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="profile-name">Full name</Label>
              <Input
                id="profile-name"
                autoComplete="name"
                aria-invalid={Boolean(errors.name)}
                aria-describedby={
                  errors.name ? "profile-name-error" : undefined
                }
                {...register("name")}
              />
              <FieldError
                id="profile-name-error"
                message={errors.name?.message}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="profile-email">Email</Label>
              <Input
                id="profile-email"
                value={user.email}
                disabled
                readOnly
                aria-describedby="profile-email-hint"
              />
              <p
                id="profile-email-hint"
                className="text-xs text-muted-foreground"
              >
                Email cannot be changed yet.
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t pt-5">
            {isDirty && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => reset({ name: user.name })}
                disabled={isSaving}
              >
                Cancel
              </Button>
            )}
            <Button type="submit" disabled={isSaving || !isDirty}>
              {isSaving && <Loader2 className="animate-spin" />}
              {isSaving ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/** Where you are a member, and your role in each. */
function OrganizationsCard() {
  const { data: orgs } = useOrganizations();
  if (!orgs || orgs.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your organizations</CardTitle>
        <CardDescription>
          Teams you belong to and your role in each.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col divide-y">
          {orgs.map((org) => (
            <li key={org.id}>
              <Link
                to={`/app/o/${org.id}`}
                className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-muted"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-accent-foreground">
                  <Building2 className="size-5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">
                  {org.name}
                </span>
                <Badge variant="secondary">{ROLE_LABELS[org.role]}</Badge>
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function SecurityCard({ email }: { email: string }) {
  const logoutMutation = useLogout();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const navigate = useNavigate();

  const logOut = () =>
    logoutMutation.mutate(undefined, {
      onSuccess: () => toast.success("Logged out"),
      onSettled: () => navigate("/login", { replace: true }),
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
                We will email you a link to set a new password.
              </p>
            </div>
            <Button variant="outline" asChild>
              <Link to="/forgot-password">Change password</Link>
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-4 pt-5">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
              <LogOut className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium">Log out</p>
              <p className="text-sm text-muted-foreground">
                End your session on this device.
              </p>
            </div>
            <Button
              variant="outline"
              onClick={logOut}
              disabled={logoutMutation.isPending}
            >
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
              Remove your account and leave every organization. This cannot be
              undone.
            </p>
          </div>
          <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
            Delete account
          </Button>
        </CardContent>
        <DeleteAccountDialog
          email={email}
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
        />
      </Card>
    </>
  );
}
