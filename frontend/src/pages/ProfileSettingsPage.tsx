import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldError } from '@/components/FieldError';
import { FormError } from '@/components/FormError';
import { EmailNotificationsCard } from '@/components/EmailNotificationsCard';
import { useAuth, useUpdateProfile } from '@/hooks/useAuth';
import { profileSchema, type ProfileFormValues } from '@/lib/validation';
import { getErrorMessage } from '@/lib/errors';
import { applyServerFieldErrors } from '@/lib/serverErrors';

export function ProfileSettingsPage() {
  const { user } = useAuth();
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
    defaultValues: { name: user?.name ?? '' },
  });

  useEffect(() => {
    if (user) reset({ name: user.name });
  }, [user, reset]);

  if (!user) return null;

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

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Profile</h1>
        <p className="mt-1 text-sm text-muted-foreground">Your personal account details.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Personal details</CardTitle>
          <CardDescription>Your name is shown to members of your organizations.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
            <FormError message={formError} />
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
            <div>
              <Button type="submit" disabled={isSaving || !isDirty}>
                {isSaving && <Loader2 className="animate-spin" />}
                {isSaving ? 'Saving…' : 'Save changes'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Password</CardTitle>
          <CardDescription>We will email you a link to set a new password.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" asChild>
            <Link to="/forgot-password">Change password</Link>
          </Button>
        </CardContent>
      </Card>

      <EmailNotificationsCard />
    </div>
  );
}
