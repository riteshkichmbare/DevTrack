import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, MailOpen } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/PasswordInput';
import { FieldError } from '@/components/FieldError';
import { FormError } from '@/components/FormError';
import { GoogleSignIn } from '@/components/GoogleSignIn';
import { AuthCard } from '@/layouts/AuthCard';
import { EMPTY_PREVIEW, useAuthPreview } from '@/components/auth/authPreview';
import { useRegister } from '@/hooks/useAuth';
import { PASSWORD_RULES, makeRegisterSchema, type RegisterFormValues } from '@/lib/validation';
import { getErrorMessage } from '@/lib/errors';
import { applyServerFieldErrors } from '@/lib/serverErrors';
import { ApiRequestError } from '@/services/api';
import { emailFromState, getPostLoginPath } from '@/lib/authRedirect';

export function RegisterPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const from = getPostLoginPath(location.state);
  // Coming from an invitation link: they join that organization, so there is none to create.
  const invited = from.startsWith('/invite/');
  const schema = useMemo(() => makeRegisterSchema({ needsOrganization: !invited }), [invited]);
  const registerMutation = useRegister();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      firstName: '',
      lastName: '',
      organizationName: '',
      email: emailFromState(location.state),
      password: '',
      confirmPassword: '',
    },
    mode: 'onTouched', // check each field when the user leaves it, then on every change
  });

  // Show what is typed on the brand panel's board (the organization and "your" card).
  const { setPreview } = useAuthPreview();
  const [firstName, lastName, organizationName] = watch(['firstName', 'lastName', 'organizationName']);
  useEffect(() => {
    setPreview({ firstName, lastName, organizationName: invited ? '' : (organizationName ?? '') });
  }, [firstName, lastName, organizationName, invited, setPreview]);
  useEffect(() => () => setPreview(EMPTY_PREVIEW), [setPreview]);

  const onSubmit = handleSubmit(async ({ firstName, lastName, organizationName, email, password }) => {
    setFormError(null);
    try {
      await registerMutation.mutateAsync({
        firstName,
        lastName,
        ...(!invited && organizationName ? { organizationName } : {}),
        email,
        password,
      });
      toast.success(invited ? `Welcome to DevTrack, ${firstName}!` : `Welcome, ${firstName}! ${organizationName} is ready.`);
      navigate(from, { replace: true });
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 409) {
        setError('email', { type: 'server', message: 'An account with this email already exists' });
        return;
      }
      if (!applyServerFieldErrors(err, setError, ['firstName', 'lastName', 'organizationName', 'email', 'password'])) {
        setFormError(getErrorMessage(err));
      }
    }
  });

  const isSubmitting = registerMutation.isPending;

  return (
    <AuthCard
      title="Create your account"
      description={
        invited ? 'Sign up to join your team on DevTrack.' : 'Set up DevTrack for you and your team.'
      }
      footer={
        <span>
          Already have an account?{' '}
          <Link to="/login" state={location.state} className="font-medium text-foreground underline-offset-4 hover:underline">
            Log in
          </Link>
        </span>
      }
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3.5 [@media(max-height:680px)]:gap-2.5">
        <FormError message={formError} />

        {invited && (
          <p className="flex items-start gap-2.5 rounded-lg border bg-primary-soft px-3 py-2.5 text-sm">
            <MailOpen className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            You were invited to an organization, so you will join it right after signing up.
          </p>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor="firstName">First name</Label>
            <Input
              id="firstName"
              autoComplete="given-name"
              placeholder="Aarav"
              aria-invalid={Boolean(errors.firstName)}
              aria-describedby={errors.firstName ? 'firstName-error' : undefined}
              {...register('firstName')}
            />
            <FieldError id="firstName-error" message={errors.firstName?.message} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="lastName">Last name</Label>
            <Input
              id="lastName"
              autoComplete="family-name"
              placeholder="Mehta"
              aria-invalid={Boolean(errors.lastName)}
              aria-describedby={errors.lastName ? 'lastName-error' : undefined}
              {...register('lastName')}
            />
            <FieldError id="lastName-error" message={errors.lastName?.message} />
          </div>
        </div>

        {!invited && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="organizationName">Organization name</Label>
            <Input
              id="organizationName"
              autoComplete="organization"
              placeholder="Acme Labs"
              aria-invalid={Boolean(errors.organizationName)}
              aria-describedby={errors.organizationName ? 'organizationName-error' : undefined}
              {...register('organizationName')}
            />
            <FieldError id="organizationName-error" message={errors.organizationName?.message} />
          </div>
        )}

        <div className="flex flex-col gap-2">
          <Label htmlFor="email">Work email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'email-error' : undefined}
            {...register('email')}
          />
          <FieldError id="email-error" message={errors.email?.message} />
        </div>

        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">Password</Label>
              <PasswordInput
                id="password"
                autoComplete="new-password"
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'password-error' : 'password-hint'}
                {...register('password')}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="confirmPassword">Confirm password</Label>
              <PasswordInput
                id="confirmPassword"
                autoComplete="new-password"
                aria-invalid={Boolean(errors.confirmPassword)}
                aria-describedby={errors.confirmPassword ? 'confirm-error' : 'password-hint'}
                {...register('confirmPassword')}
              />
            </div>
          </div>
          {/* One line under both: the rules, or whichever error applies. */}
          {errors.password || errors.confirmPassword ? (
            <>
              <FieldError id="password-error" message={errors.password?.message} />
              <FieldError id="confirm-error" message={errors.confirmPassword?.message} />
            </>
          ) : (
            <p id="password-hint" className="text-xs text-muted-foreground">
              {PASSWORD_RULES}
            </p>
          )}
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
