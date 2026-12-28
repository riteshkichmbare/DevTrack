import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldError } from '@/components/FieldError';
import { FormError } from '@/components/FormError';
import { useCreateOrganization } from '@/hooks/useOrganizations';
import { organizationSchema, type OrganizationFormValues } from '@/lib/validation';
import { getErrorMessage } from '@/lib/errors';
import { applyServerFieldErrors } from '@/lib/serverErrors';
import type { Organization } from '@/types/organization';

type Props = {
  onCreated: (org: Organization) => void;
  submitLabel?: string;
  autoFocus?: boolean;
};

/** Organization name form, shared by the onboarding page and the create dialog. */
export function CreateOrganizationForm({ onCreated, submitLabel = 'Create organization', autoFocus }: Props) {
  const createMutation = useCreateOrganization();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<OrganizationFormValues>({
    resolver: zodResolver(organizationSchema),
    defaultValues: { name: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      onCreated(await createMutation.mutateAsync(values));
    } catch (err) {
      if (!applyServerFieldErrors(err, setError, ['name'])) setFormError(getErrorMessage(err));
    }
  });

  const isSubmitting = createMutation.isPending;

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <FormError message={formError} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="org-name">Organization name</Label>
        <Input
          id="org-name"
          placeholder="Acme Engineering"
          autoComplete="organization"
          autoFocus={autoFocus}
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? 'org-name-error' : 'org-name-hint'}
          {...register('name')}
        />
        {errors.name ? (
          <FieldError id="org-name-error" message={errors.name.message} />
        ) : (
          <p id="org-name-hint" className="text-xs text-muted-foreground">
            Usually your company or team name. You can change it later.
          </p>
        )}
      </div>
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting && <Loader2 className="animate-spin" />}
        {isSubmitting ? 'Creating…' : submitLabel}
      </Button>
    </form>
  );
}
