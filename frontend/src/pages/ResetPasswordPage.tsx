import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/PasswordInput';
import { FieldError } from '@/components/FieldError';
import { FormError } from '@/components/FormError';
import { AuthCard } from '@/layouts/AuthCard';
import { AUTH_QUERY_KEY } from '@/hooks/useAuth';
import { PASSWORD_RULES, resetPasswordSchema, type ResetPasswordFormValues } from '@/lib/validation';
import { getErrorMessage } from '@/lib/errors';
import { applyServerFieldErrors } from '@/lib/serverErrors';
import { ApiRequestError } from '@/services/api';
import * as authService from '@/services/auth';

const requestNewLink = (
  <Link to="/forgot-password" className="font-medium text-foreground underline-offset-4 hover:underline">
    Request a new link
  </Link>
);

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const tokenLooksValid = /^[a-f0-9]{64}$/.test(token);

  const [formError, setFormError] = useState<string | null>(null);
  const [linkExpired, setLinkExpired] = useState(false);
  const mutation = useMutation({
    mutationFn: (password: string) => authService.resetPassword(token, password),
  });

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
    mode: 'onTouched',
  });

  const onSubmit = handleSubmit(async ({ password }) => {
    setFormError(null);
    try {
      const message = await mutation.mutateAsync(password);
      // The server logs out every session after a reset, so forget any cached user too.
      queryClient.setQueryData(AUTH_QUERY_KEY, null);
      toast.success(message);
      navigate('/login', { replace: true });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'INVALID_RESET_TOKEN') {
        setLinkExpired(true);
        return;
      }
      if (!applyServerFieldErrors(err, setError, ['password'])) setFormError(getErrorMessage(err));
    }
  });

  if (!tokenLooksValid || linkExpired) {
    return (
      <AuthCard
        title="This link does not work"
        description="Password reset links can be used once and expire after 1 hour."
        footer={requestNewLink}
      >
        <Button asChild className="w-full">
          <Link to="/forgot-password">Send me a new link</Link>
        </Button>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Set a new password" description="Choose a password you have not used here before." footer={requestNewLink}>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <FormError message={formError} />

        <div className="flex flex-col gap-2">
          <Label htmlFor="password">New password</Label>
          <PasswordInput
            id="password"
            autoComplete="new-password"
            autoFocus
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
          <Label htmlFor="confirmPassword">Confirm new password</Label>
          <PasswordInput
            id="confirmPassword"
            autoComplete="new-password"
            aria-invalid={Boolean(errors.confirmPassword)}
            aria-describedby={errors.confirmPassword ? 'confirm-error' : undefined}
            {...register('confirmPassword')}
          />
          <FieldError id="confirm-error" message={errors.confirmPassword?.message} />
        </div>

        <Button type="submit" disabled={mutation.isPending} className="w-full">
          {mutation.isPending && <Loader2 className="animate-spin" />}
          {mutation.isPending ? 'Saving…' : 'Reset password'}
        </Button>
      </form>
    </AuthCard>
  );
}
