import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldError } from '@/components/FieldError';
import { FormError } from '@/components/FormError';
import { useDeleteAccount } from '@/hooks/useAuth';
import { getErrorMessage } from '@/lib/errors';
import { ApiRequestError } from '@/services/api';

type BlockingOrg = { id: string; name: string };
type FieldErrors = { email?: string; password?: string };

/**
 * Asks for the account email (typed out) and the password before deleting the account for good.
 * The server refuses while you are the only owner of a team that still has other members; the
 * dialog then lists those organizations with a link to their members page.
 */
export function DeleteAccountDialog({
  email: accountEmail,
  hasPassword,
  open,
  onOpenChange,
}: {
  email: string;
  /** False for Google-only accounts: no password field. */
  hasPassword: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const deleteMutation = useDeleteAccount();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [blocking, setBlocking] = useState<BlockingOrg[]>([]);

  const emailMatches = email.trim().toLowerCase() === accountEmail.toLowerCase();
  const isDeleting = deleteMutation.isPending;

  const reset = () => {
    setEmail('');
    setPassword('');
    setFieldErrors({});
    setFormError(null);
    setBlocking([]);
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!emailMatches) return;
    if (hasPassword && !password) return setFieldErrors({ password: 'Enter your password to confirm' });
    setFieldErrors({});
    setFormError(null);
    setBlocking([]);
    try {
      await deleteMutation.mutateAsync({ email: email.trim(), ...(hasPassword ? { password } : {}) });
      toast.success('Your account was deleted');
      navigate('/login', { replace: true });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'VALIDATION_ERROR' && Array.isArray(err.details)) {
        const next: FieldErrors = {};
        for (const issue of err.details as { path?: string[]; message?: string }[]) {
          const field = issue.path?.[0];
          if (field === 'email' || field === 'password') next[field] = issue.message;
        }
        if (Object.keys(next).length > 0) return setFieldErrors(next);
      }
      if (err instanceof ApiRequestError && err.code === 'OWNS_ORGANIZATIONS') {
        const orgs = (err.details as { organizations?: BlockingOrg[] } | undefined)?.organizations ?? [];
        if (orgs.length > 0) return setBlocking(orgs);
      }
      setFormError(getErrorMessage(err));
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (isDeleting) return;
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <span className="mb-1 grid size-11 place-items-center rounded-full bg-destructive/10 text-destructive">
              <AlertTriangle className="size-5" aria-hidden />
            </span>
            <DialogTitle>Delete your account?</DialogTitle>
            <DialogDescription>
              This cannot be undone. Your profile is removed and you leave every organization. Organizations where
              you are the only member are deleted with all their projects and tasks. Your comments stay, shown as
              “Former member”.
            </DialogDescription>
          </DialogHeader>

          {blocking.length > 0 && (
            <div role="alert" className="flex flex-col gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
              <p className="font-medium">You are the only owner of:</p>
              <ul className="flex flex-col gap-1">
                {blocking.map((org) => (
                  <li key={org.id} className="flex items-center justify-between gap-3">
                    <span className="truncate">{org.name}</span>
                    <Link
                      // Only the id is known here; the old-style link redirects to the readable one.
                      to={`/app/o/${org.id}/members`}
                      onClick={() => onOpenChange(false)}
                      className="shrink-0 font-medium text-primary hover:underline"
                    >
                      Manage members
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="text-muted-foreground">Make someone else an owner, or remove the other members, then try again.</p>
            </div>
          )}
          <FormError message={formError} />

          <div className="flex flex-col gap-2">
            <Label htmlFor="delete-email">
              Type <span className="font-semibold">{accountEmail}</span> to confirm
            </Label>
            <Input
              id="delete-email"
              type="email"
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? 'delete-email-error' : undefined}
            />
            <FieldError id="delete-email-error" message={fieldErrors.email} />
          </div>
          {hasPassword && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="delete-password">Password</Label>
              <Input
                id="delete-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? 'delete-password-error' : undefined}
              />
              <FieldError id="delete-password-error" message={fieldErrors.password} />
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isDeleting}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!emailMatches || isDeleting}
              className="bg-destructive text-white shadow-destructive/25 hover:bg-destructive/90 dark:text-white"
            >
              {isDeleting && <Loader2 className="animate-spin" />}
              {isDeleting ? 'Deleting…' : 'Delete account'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
