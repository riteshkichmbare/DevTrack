import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { Loader2, MailCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldError } from '@/components/FieldError';
import { FormError } from '@/components/FormError';
import { AuthCard } from '@/layouts/AuthCard';
import { forgotPasswordSchema, type ForgotPasswordFormValues } from '@/lib/validation';
import { getErrorMessage } from '@/lib/errors';
import { applyServerFieldErrors } from '@/lib/serverErrors';
import * as authService from '@/services/auth';

const backToLogin = (
  <Link to="/login" className="font-medium text-foreground underline-offset-4 hover:underline">
    Back to log in
  </Link>
);

export function ForgotPasswordPage() {
  const [formError, setFormError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const mutation = useMutation({ mutationFn: authService.forgotPassword });

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
    mode: 'onTouched',
  });

  const onSubmit = handleSubmit(async ({ email }) => {
    setFormError(null);
    try {
      await mutation.mutateAsync(email);
      setSentTo(email);
    } catch (err) {
      if (!applyServerFieldErrors(err, setError, ['email'])) setFormError(getErrorMessage(err));
    }
  });

  if (sentTo) {
    return (
      <AuthCard title="Check your email" description="We are on it." footer={backToLogin}>
        <div className="flex flex-col items-center gap-3 text-center text-sm text-muted-foreground">
          <MailCheck className="size-10 text-foreground" />
          <p>
            If an account exists for <span className="font-medium text-foreground">{sentTo}</span>, we sent a link to
            reset the password. It expires in 1 hour.
          </p>
          <p>Did not get it? Check your spam folder, or</p>
          <Button variant="outline" className="w-full" onClick={() => setSentTo(null)}>
            Try another email
          </Button>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Forgot your password?"
      description="Enter your account email and we will send you a link to set a new one."
      footer={backToLogin}
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <FormError message={formError} />

        <div className="flex flex-col gap-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            autoFocus
            placeholder="you@example.com"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'email-error' : undefined}
            {...register('email')}
          />
          <FieldError id="email-error" message={errors.email?.message} />
        </div>

        <Button type="submit" disabled={mutation.isPending} className="w-full">
          {mutation.isPending && <Loader2 className="animate-spin" />}
          {mutation.isPending ? 'Sending link…' : 'Send reset link'}
        </Button>
      </form>
    </AuthCard>
  );
}
