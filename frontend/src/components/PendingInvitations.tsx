import { useState } from 'react';
import { Mail, MailPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { FormError } from '@/components/FormError';
import { useInvitations, useRevokeInvitation } from '@/hooks/useInvitations';
import { ROLE_LABELS } from '@/lib/permissions';
import { getErrorMessage } from '@/lib/errors';
import type { Invitation } from '@/types/invitation';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const DAY_MS = 24 * 60 * 60 * 1000;

function expiryText(expiresAt: string): { text: string; expired: boolean } {
  const msLeft = new Date(expiresAt).getTime() - Date.now();
  if (msLeft <= 0) return { text: 'Expired', expired: true };
  const days = Math.ceil(msLeft / DAY_MS);
  return { text: days === 1 ? 'Expires within a day' : `Expires in ${days} days`, expired: false };
}

/** Pending invitations, shown to owners and admins under the members table. */
export function PendingInvitations({ orgId }: { orgId: string }) {
  const { data: invitations, isLoading, error } = useInvitations(orgId);
  const revokeMutation = useRevokeInvitation(orgId);
  const [toRevoke, setToRevoke] = useState<Invitation | null>(null);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <span className="flex size-7 items-center justify-center rounded-md bg-primary-soft text-primary">
            <MailPlus className="size-4" aria-hidden />
          </span>
          Pending invitations
        </CardTitle>
        <CardDescription>People who have been invited but have not joined yet.</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : error ? (
          <FormError message={getErrorMessage(error)} />
        ) : !invitations?.length ? (
          <p className="text-sm text-muted-foreground">No pending invitations.</p>
        ) : (
          <ul className="divide-y" aria-label="Pending invitations">
            {invitations.map((invitation) => {
              const expiry = expiryText(invitation.expiresAt);
              return (
                <li key={invitation.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                  <Mail className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{invitation.email}</p>
                    <p className="text-xs text-muted-foreground">
                      Sent {dateFormat.format(new Date(invitation.createdAt))}
                      {invitation.invitedBy && ` by ${invitation.invitedBy.name}`}
                    </p>
                  </div>
                  <Badge variant="secondary">{ROLE_LABELS[invitation.role]}</Badge>
                  {expiry.expired ? (
                    <Badge variant="destructive">Expired</Badge>
                  ) : (
                    <span className="text-xs text-muted-foreground">{expiry.text}</span>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => setToRevoke(invitation)}>
                    Revoke
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>

      <ConfirmDialog
        open={Boolean(toRevoke)}
        onOpenChange={(open) => !open && setToRevoke(null)}
        title="Revoke invitation?"
        description={`The link sent to ${toRevoke?.email ?? ''} will stop working. You can invite them again later.`}
        confirmLabel="Revoke"
        pendingLabel="Revoking…"
        destructive
        onConfirm={async () => {
          if (!toRevoke) return;
          await revokeMutation.mutateAsync(toRevoke.id);
          toast.success(`Invitation to ${toRevoke.email} revoked`);
        }}
      />
    </Card>
  );
}
