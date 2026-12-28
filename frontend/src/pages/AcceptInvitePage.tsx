import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Loader2, MailX } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { FormError } from '@/components/FormError';
import { useAuth, useLogout } from '@/hooks/useAuth';
import { useAcceptInvitation, useDeclineInvitation, useInvitationPreview } from '@/hooks/useInvitations';
import { ROLE_LABELS } from '@/lib/permissions';
import { getErrorMessage } from '@/lib/errors';
import { ApiRequestError } from '@/services/api';
import type { InvitationPreview } from '@/types/invitation';

/** Why a link cannot be used, by backend error code. */
const LINK_ERRORS: Record<string, { title: string; text: string }> = {
  INVITATION_NOT_FOUND: {
    title: 'Invitation not found',
    text: 'This link is not valid. Check that you copied the whole link from the email.',
  },
  INVITATION_EXPIRED: {
    title: 'This invitation has expired',
    text: 'Invitation links work for 7 days. Ask the person who invited you to send a new one.',
  },
  INVITATION_REVOKED: {
    title: 'This invitation was cancelled',
    text: 'It was revoked or replaced by a newer invitation. Check your email for a newer link, or ask for a new one.',
  },
  INVITATION_USED: {
    title: 'This invitation has already been used',
    text: 'It was already accepted or declined. If you joined, you will find the organization in DevTrack.',
  },
};

/** /invite/:token, the page the emailed link opens. Works logged in or out. */
export function AcceptInvitePage() {
  const { token } = useParams<{ token: string }>();
  const { user, isLoggedIn, isLoading: authLoading } = useAuth();
  const preview = useInvitationPreview(token);

  if (preview.isLoading || authLoading) {
    return (
      <InviteShell>
        <div className="flex justify-center py-12" role="status" aria-label="Loading invitation">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      </InviteShell>
    );
  }

  if (preview.error || !preview.data) {
    const code = preview.error instanceof ApiRequestError ? preview.error.code : '';
    const known = LINK_ERRORS[code];
    return (
      <InviteShell>
        <Card>
          <CardHeader className="items-center text-center">
            <MailX className="mx-auto size-10 text-muted-foreground" aria-hidden />
            <CardTitle className="text-xl">{known?.title ?? 'Could not open this invitation'}</CardTitle>
            <CardDescription>{known?.text ?? getErrorMessage(preview.error)}</CardDescription>
          </CardHeader>
          <CardFooter className="justify-center">
            <Button asChild variant="outline">
              <Link to={isLoggedIn ? '/app' : '/'}>Go to DevTrack</Link>
            </Button>
          </CardFooter>
        </Card>
      </InviteShell>
    );
  }

  const invitation = preview.data;
  return (
    <InviteShell>
      <Card>
        <CardHeader className="text-center">
          <CardTitle className="text-xl">Join {invitation.organization.name}</CardTitle>
          <CardDescription>
            {invitation.invitedBy ? `${invitation.invitedBy.name} invited you` : 'You are invited'} to join{' '}
            <span className="font-medium text-foreground">{invitation.organization.name}</span> on DevTrack.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 rounded-lg border p-4 text-sm">
            <dt className="text-muted-foreground">Role</dt>
            <dd>
              <Badge variant="secondary">{ROLE_LABELS[invitation.role]}</Badge>
            </dd>
            <dt className="text-muted-foreground">Sent to</dt>
            <dd className="truncate">{invitation.email}</dd>
          </dl>

          {!isLoggedIn || !user ? (
            <LoggedOutActions invitation={invitation} />
          ) : user.email !== invitation.email ? (
            <WrongAccount invitedEmail={invitation.email} currentEmail={user.email} />
          ) : (
            <AnswerActions token={token!} invitation={invitation} />
          )}
        </CardContent>
      </Card>
    </InviteShell>
  );
}

function InviteShell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-md px-6 py-16">{children}</div>;
}

/** Log in or register first; both pages bring the user back here afterwards. */
function LoggedOutActions({ invitation }: { invitation: InvitationPreview }) {
  const location = useLocation();
  const state = { from: location.pathname, email: invitation.email };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-center text-sm text-muted-foreground">
        Log in or create an account with <span className="font-medium text-foreground">{invitation.email}</span> to
        answer this invitation.
      </p>
      <Button asChild>
        <Link to="/login" state={state}>
          Log in to accept
        </Link>
      </Button>
      <Button asChild variant="outline">
        <Link to="/register" state={state}>
          Create an account
        </Link>
      </Button>
    </div>
  );
}

function WrongAccount({ invitedEmail, currentEmail }: { invitedEmail: string; currentEmail: string }) {
  const logoutMutation = useLogout();

  return (
    <div className="flex flex-col gap-3">
      <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
        You are logged in as <span className="font-medium">{currentEmail}</span>, but this invitation was sent to{' '}
        <span className="font-medium">{invitedEmail}</span>. Log out and use that account to accept it.
      </div>
      <Button variant="outline" onClick={() => logoutMutation.mutate()} disabled={logoutMutation.isPending}>
        {logoutMutation.isPending && <Loader2 className="animate-spin" />}
        Log out and switch account
      </Button>
    </div>
  );
}

function AnswerActions({ token, invitation }: { token: string; invitation: InvitationPreview }) {
  const navigate = useNavigate();
  const acceptMutation = useAcceptInvitation(token);
  const declineMutation = useDeclineInvitation(token);
  const [declined, setDeclined] = useState(false);
  const busy = acceptMutation.isPending || declineMutation.isPending;
  const error = acceptMutation.error ?? declineMutation.error;

  if (declined) {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <p className="text-sm text-muted-foreground">
          You declined the invitation to {invitation.organization.name}.
        </p>
        <Button asChild variant="outline">
          <Link to="/app">Go to DevTrack</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <FormError message={error ? getErrorMessage(error) : null} />
      <Button
        disabled={busy}
        onClick={() =>
          acceptMutation.mutate(undefined, {
            onSuccess: (org) => {
              toast.success(`You joined ${org.name}`);
              navigate(`/app/o/${org.id}`, { replace: true });
            },
          })
        }
      >
        {acceptMutation.isPending && <Loader2 className="animate-spin" />}
        {acceptMutation.isPending ? 'Joining…' : 'Accept invitation'}
      </Button>
      <Button
        variant="outline"
        disabled={busy}
        onClick={() => declineMutation.mutate(undefined, { onSuccess: () => setDeclined(true) })}
      >
        {declineMutation.isPending && <Loader2 className="animate-spin" />}
        Decline
      </Button>
    </div>
  );
}
