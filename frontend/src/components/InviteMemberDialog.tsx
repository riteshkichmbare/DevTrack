import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FieldError } from '@/components/FieldError';
import { FormError } from '@/components/FormError';
import { useCreateInvitation } from '@/hooks/useInvitations';
import { ROLE_LABELS } from '@/lib/permissions';
import { inviteSchema, type InviteFormValues } from '@/lib/validation';
import { getErrorMessage } from '@/lib/errors';
import { applyServerFieldErrors } from '@/lib/serverErrors';
import { ApiRequestError } from '@/services/api';
import { INVITABLE_ROLES } from '@/types/invitation';

const ROLE_HINTS: Record<(typeof INVITABLE_ROLES)[number], string> = {
  admin: 'Manages members and settings',
  project_manager: 'Plans projects and tasks',
  developer: 'Works on tasks',
};

type Props = { orgId: string; orgName: string; open: boolean; onOpenChange: (open: boolean) => void };

export function InviteMemberDialog({ orgId, orgName, open, onOpenChange }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite to {orgName}</DialogTitle>
          <DialogDescription>We'll email them a link to join. It works for 7 days.</DialogDescription>
        </DialogHeader>
        {/* Mounted only while open, so the form starts empty every time. */}
        {open && <InviteForm orgId={orgId} onSent={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function InviteForm({ orgId, onSent }: { orgId: string; onSent: () => void }) {
  const createMutation = useCreateInvitation(orgId);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<InviteFormValues>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { email: '', role: 'developer' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const invitation = await createMutation.mutateAsync(values);
      toast.success(`Invitation sent to ${invitation.email}`);
      onSent();
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'ALREADY_MEMBER') {
        setError('email', { type: 'server', message: err.message });
        return;
      }
      if (!applyServerFieldErrors(err, setError, ['email', 'role'])) setFormError(getErrorMessage(err));
    }
  });

  const isSending = createMutation.isPending;

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <FormError message={formError} />

      <div className="flex flex-col gap-2">
        <Label htmlFor="invite-email">Email</Label>
        <Input
          id="invite-email"
          type="email"
          autoComplete="off"
          autoFocus
          placeholder="teammate@example.com"
          aria-invalid={Boolean(errors.email)}
          aria-describedby={errors.email ? 'invite-email-error' : undefined}
          {...register('email')}
        />
        <FieldError id="invite-email-error" message={errors.email?.message} />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="invite-role">Role</Label>
        <Controller
          control={control}
          name="role"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger id="invite-role" className="w-full" aria-invalid={Boolean(errors.role)}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {INVITABLE_ROLES.map((role) => (
                  <SelectItem key={role} value={role}>
                    {ROLE_LABELS[role]}
                    <span className="text-xs text-muted-foreground">· {ROLE_HINTS[role]}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        <FieldError id="invite-role-error" message={errors.role?.message} />
      </div>

      <Button type="submit" disabled={isSending}>
        {isSending && <Loader2 className="animate-spin" />}
        {isSending ? 'Sending…' : 'Send invitation'}
      </Button>
    </form>
  );
}
