import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/PasswordInput';
import { FieldError } from '@/components/FieldError';
import { FormError } from '@/components/FormError';
import { GoogleSignIn } from '@/components/GoogleSignIn';
import { AuthCard } from '@/layouts/AuthCard';
import { useRegister } from '@/hooks/useAuth';
import { PASSWORD_RULES, registerSchema, type RegisterFormValues } from '@/lib/validation';
import { getErrorMessage } from '@/lib/errors';
import { applyServerFieldErrors } from '@/lib/serverErrors';
import { ApiRequestError } from '@/services/api';
import { emailFromState, getPostLoginPath } from '@/lib/authRedirect';

export function RegisterPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const from = getPostLoginPath(location.state);
  const registerMutation = useRegister();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: '', email: emailFromState(location.state), password: '', confirmPassword: '' },
    mode: 'onTouched', // check each field when the user leaves it, then on every change
  });

  const onSubmit = handleSubmit(async ({ name, email, password }) => {
    setFormError(null);
    try {
      const user = await registerMutation.mutateAsync({ name, email, password });
      toast.success(`Welcome to DevTrack, ${user.name}!`);
      navigate(from, { replace: true });
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 409) {
        setError('email', { type: 'server', message: 'An account with this email already exists' });
        return;
      }
      if (!applyServerFieldErrors(err, setError, ['name', 'email', 'password'])) {
        setFormError(getErrorMessage(err));
      }
    }
  });

  const isSubmitting = registerMutation.isPending;

  return (
    <AuthCard
      title="Create your account"
      description="Start tracking what your team planned and what actually happened."
      footer={
        <span>
          Already have an account?{' '}
          <Link to="/login" state={location.state} className="font-medium text-foreground underline-offset-4 hover:underline">
            Log in
          </Link>
        </span>
      }
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <FormError message={formError} />

        <div className="flex flex-col gap-2">
          <Label htmlFor="name">Full name</Label>
          <Input
            id="name"
            autoComplete="name"
            placeholder="Ritesh Kumar"
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? 'name-error' : undefined}
            {...register('name')}
          />
          <FieldError id="name-error" message={errors.name?.message} />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'email-error' : undefined}
            {...register('email')}
          />
          <FieldError id="email-error" message={errors.email?.message} />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="password">Password</Label>
          <PasswordInput
            id="password"
            autoComplete="new-password"
            aria-invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? 'password-error' : 'password-hint'}
            {...register('password')}
          />
          {errors.password ? (
            <FieldError id="password-error" message={errors.password.message} />
          ) : (
            <p id="password-hint" className="text-xs text-muted-foreground">{PASSWORD_RULES}</p>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="confirmPassword">Confirm password</Label>
          <PasswordInput
            id="confirmPassword"
            autoComplete="new-password"
            aria-invalid={Boolean(errors.confirmPassword)}
            aria-describedby={errors.confirmPassword ? 'confirm-error' : undefined}
            {...register('confirmPassword')}
          />
          <FieldError id="confirm-error" message={errors.confirmPassword?.message} />
        </div>

        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting && <Loader2 className="animate-spin" />}
          {isSubmitting ? 'Creating account…' : 'Create account'}
        </Button>

        <GoogleSignIn />
      </form>
    </AuthCard>
  );
}
