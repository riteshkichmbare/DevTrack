import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { KeyRound, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { FieldError } from '@/components/FieldError';
import { FormError } from '@/components/FormError';
import { PasswordInput } from '@/components/PasswordInput';
import { getErrorMessage } from '@/lib/errors';
import { applyServerFieldErrors } from '@/lib/serverErrors';
import { changePasswordSchema, PASSWORD_RULES, type ChangePasswordFormValues } from '@/lib/validation';
import * as authService from '@/services/auth';

const EMPTY: ChangePasswordFormValues = { currentPassword: '', newPassword: '', confirmPassword: '' };

/**
 * Change password while logged in. The current password comes first: the server checks it before
 * anything changes, so someone using a logged-in browser cannot take over the account.
 */
export function ChangePasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<ChangePasswordFormValues>({ resolver: zodResolver(changePasswordSchema), defaultValues: EMPTY });

  const change = useMutation({ mutationFn: authService.changePassword });

  const close = () => {
    reset(EMPTY);
    setFormError(null);
    onOpenChange(false);
  };

  const onSubmit = handleSubmit(async ({ currentPassword, newPassword }) => {
    setFormError(null);
    try {
      await change.mutateAsync({ currentPassword, newPassword });
      toast.success('Password changed', { description: 'Your other devices have been logged out.' });
      close();
    } catch (err) {
      if (!applyServerFieldErrors(err, setError, ['currentPassword', 'newPassword'])) setFormError(getErrorMessage(err));
    }
  });

  const saving = change.isPending;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (saving) return;
        if (next) onOpenChange(true);
        else close();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <span className="mb-1 grid size-11 place-items-center rounded-full bg-primary/10 text-primary">
              <KeyRound className="size-5" aria-hidden />
            </span>
            <DialogTitle>Change password</DialogTitle>
            <DialogDescription>Enter your current password first. Other devices will be logged out.</DialogDescription>
          </DialogHeader>

          <FormError message={formError} />

          <div className="flex flex-col gap-2">
            <Label htmlFor="current-password">Current password</Label>
            <PasswordInput
              id="current-password"
              autoComplete="current-password"
              autoFocus
              aria-invalid={Boolean(errors.currentPassword)}
              aria-describedby={errors.currentPassword ? 'current-password-error' : undefined}
              {...register('currentPassword')}
            />
            <FieldError id="current-password-error" message={errors.currentPassword?.message} />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="new-password">New password</Label>
            <PasswordInput
              id="new-password"
              autoComplete="new-password"
              aria-invalid={Boolean(errors.newPassword)}
              aria-describedby={errors.newPassword ? 'new-password-error' : 'new-password-hint'}
              {...register('newPassword')}
            />
            {errors.newPassword ? (
              <FieldError id="new-password-error" message={errors.newPassword.message} />
            ) : (
              <p id="new-password-hint" className="text-xs text-muted-foreground">
                {PASSWORD_RULES}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="confirm-new-password">Confirm new password</Label>
            <PasswordInput
              id="confirm-new-password"
              autoComplete="new-password"
              aria-invalid={Boolean(errors.confirmPassword)}
              aria-describedby={errors.confirmPassword ? 'confirm-new-password-error' : undefined}
              {...register('confirmPassword')}
            />
            <FieldError id="confirm-new-password-error" message={errors.confirmPassword?.message} />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={close} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="animate-spin" />}
              {saving ? 'Changing…' : 'Change password'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
