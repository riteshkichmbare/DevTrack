import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ExternalLink, GitBranch, Loader2, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { FormError } from '@/components/FormError';
import { useDisconnectGithub, useGithubConnection, useStartGithubInstall } from '@/hooks/useGithub';
import { canManageOrg } from '@/lib/permissions';
import { getErrorMessage } from '@/lib/errors';
import type { Organization } from '@/types/organization';
import type { GithubInstallation } from '@/types/github';

/** What the backend's GitHub callback reports in ?github_error=… */
const ERROR_MESSAGES: Record<string, string> = {
  forbidden_installation: 'GitHub says your account cannot access that installation, so it was not connected.',
  already_connected: 'That GitHub account is already connected to another DevTrack organization.',
  wrong_user: 'The GitHub connection was started by a different DevTrack user. Please start again.',
  login_required: 'Your session ended before GitHub sent you back. Log in and try again.',
  forbidden: 'Only owners and admins can connect GitHub.',
  unverified: 'GitHub did not confirm your account. Turn on "Request user authorization (OAuth) during installation" in the GitHub App.',
  github_failed: 'GitHub could not be reached. Please try again.',
  not_configured: 'GitHub is not configured on this server.',
};

/** Shows the result of the GitHub redirect once, then removes it from the address. */
function useGithubRedirectResult() {
  const [params, setParams] = useSearchParams();
  const result = params.get('github');
  const error = params.get('github_error');

  useEffect(() => {
    if (!result && !error) return;
    // A fixed id: React may run this effect twice (development), and one result needs one toast.
    const opts = { id: 'github-redirect-result' };
    if (result === 'connected') toast.success('GitHub connected', opts);
    else if (result === 'requested') toast.info('Install requested. A GitHub organization admin has to approve it.', opts);
    else if (error) toast.error(ERROR_MESSAGES[error] ?? 'GitHub could not be connected.', opts);
    setParams(
      (prev) => {
        prev.delete('github');
        prev.delete('github_error');
        return prev;
      },
      { replace: true },
    );
  }, [result, error, setParams]);
}

/** Organization settings: connect the organization to the DevTrack GitHub App. */
export function GithubConnectionCard({ org }: { org: Organization }) {
  useGithubRedirectResult();
  const { data, isLoading, error } = useGithubConnection(org.id);
  const installMutation = useStartGithubInstall(org.id);
  const disconnectMutation = useDisconnectGithub(org.id);
  const [toDisconnect, setToDisconnect] = useState<GithubInstallation | null>(null);
  const canManage = canManageOrg(org.role);

  const installations = data?.installations ?? [];
  const connected = installations.length > 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <span className="flex size-7 items-center justify-center rounded-md bg-primary-soft text-primary">
            <GitBranch className="size-4" aria-hidden />
          </span>
          GitHub
        </CardTitle>
        <CardDescription>
          Commits and pull requests that mention a task key, like <span className="font-mono">WEB-12</span>, appear on
          that task.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : error ? (
          <FormError message={getErrorMessage(error)} />
        ) : (
          <>
            {installations.map((installation) => {
              const repos = data!.repositories.filter((r) => r.installationId === installation.installationId);
              return (
                <div key={installation.installationId} className="flex flex-col gap-3 rounded-lg border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{installation.account?.login ?? `Installation ${installation.installationId}`}</span>
                      {installation.status === 'suspended' ? (
                        <Badge variant="destructive">Suspended</Badge>
                      ) : (
                        <Badge variant="secondary">Connected</Badge>
                      )}
                    </div>
                    {canManage && (
                      <Button variant="outline" size="sm" onClick={() => setToDisconnect(installation)}>
                        Disconnect
                      </Button>
                    )}
                  </div>
                  {repos.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No repositories shared with DevTrack yet.</p>
                  ) : (
                    <ul className="flex flex-col gap-1 text-sm">
                      {repos.map((repo) => (
                        <li key={repo.id} className="flex items-center gap-2">
                          <GitBranch className="size-4 text-muted-foreground" aria-hidden />
                          {repo.htmlUrl ? (
                            <a href={repo.htmlUrl} target="_blank" rel="noreferrer" className="hover:underline">
                              {repo.fullName}
                            </a>
                          ) : (
                            repo.fullName
                          )}
                          {repo.private && <Lock className="size-3 text-muted-foreground" aria-label="Private" />}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}

            {!connected && <p className="text-sm text-muted-foreground">No GitHub account is connected.</p>}

            {canManage ? (
              data?.configured ? (
                <div className="flex flex-col gap-2">
                  <FormError message={installMutation.error ? getErrorMessage(installMutation.error) : null} />
                  <div>
                    <Button
                      variant={connected ? 'outline' : 'default'}
                      disabled={installMutation.isPending || installMutation.isSuccess}
                      onClick={() => installMutation.mutate()}
                    >
                      {installMutation.isPending || installMutation.isSuccess ? (
                        <Loader2 className="animate-spin" />
                      ) : (
                        <ExternalLink />
                      )}
                      {connected ? 'Connect another GitHub account' : 'Connect GitHub'}
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    You'll install the DevTrack app on GitHub and choose which repositories it can read.
                  </p>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">GitHub is not configured on this server yet.</p>
              )
            ) : (
              !connected && <p className="text-sm text-muted-foreground">Ask an owner or admin to connect GitHub.</p>
            )}
          </>
        )}
      </CardContent>

      <ConfirmDialog
        open={toDisconnect !== null}
        onOpenChange={(open) => !open && setToDisconnect(null)}
        title={`Disconnect ${toDisconnect?.account?.login ?? 'GitHub'}?`}
        description="New commits and pull requests from its repositories will stop appearing in DevTrack. Activity already saved stays on its tasks. The app stays installed on GitHub until you uninstall it there."
        confirmLabel="Disconnect"
        pendingLabel="Disconnecting…"
        destructive
        onConfirm={async () => {
          await disconnectMutation.mutateAsync(toDisconnect!.installationId);
          toast.success('GitHub disconnected');
        }}
      />
    </Card>
  );
}
