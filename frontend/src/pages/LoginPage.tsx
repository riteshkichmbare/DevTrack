import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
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
import { GOOGLE_ERROR_MESSAGES, GoogleSignIn } from '@/components/GoogleSignIn';
import { AuthCard } from '@/layouts/AuthCard';
import { useLogin } from '@/hooks/useAuth';
import { loginSchema, type LoginFormValues } from '@/lib/validation';
import { getErrorMessage } from '@/lib/errors';
import { applyServerFieldErrors } from '@/lib/serverErrors';
import { emailFromState, getPostLoginPath } from '@/lib/authRedirect';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const from = getPostLoginPath(location.state);
  const [searchParams] = useSearchParams();
  const loginMutation = useLogin();
  // The server's Google callback redirects here with ?error=... when Google sign-in fails.
  const googleError = GOOGLE_ERROR_MESSAGES[searchParams.get('error') ?? ''] ?? null;
  const [formError, setFormError] = useState<string | null>(googleError);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: emailFromState(location.state), password: '' },
    mode: 'onTouched', // check each field when the user leaves it, then on every change
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const user = await loginMutation.mutateAsync(values);
      toast.success(`Welcome back, ${user.name}!`);
      navigate(from, { replace: true });
    } catch (err) {
      if (!applyServerFieldErrors(err, setError, ['email', 'password'])) {
        setFormError(getErrorMessage(err));
      }
    }
  });

  const isSubmitting = loginMutation.isPending;

  return (
    <AuthCard
      title="Welcome back"
      description="Log in to pick up where your team left off."
      footer={
        <span>
          No account?{' '}
          <Link to="/register" state={location.state} className="font-medium text-foreground underline-offset-4 hover:underline">
            Create one
          </Link>
        </span>
      }
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <FormError message={formError} />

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
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link
              to="/forgot-password"
              className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <PasswordInput
            id="password"
            autoComplete="current-password"
            aria-invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? 'password-error' : undefined}
            {...register('password')}
          />
          <FieldError id="password-error" message={errors.password?.message} />
        </div>

        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting && <Loader2 className="animate-spin" />}
          {isSubmitting ? 'Logging in…' : 'Log in'}
        </Button>

        <GoogleSignIn />
      </form>
    </AuthCard>
  );
}
