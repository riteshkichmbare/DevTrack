import { Link, isRouteErrorResponse, useRouteError } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/Logo';

/** A page chunk could not be downloaded: usually a new version was deployed while the tab was open. */
function isChunkLoadError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Failed to fetch/i.test(message);
}

/** Shown instead of a page when it fails to load or crashes while rendering. */
export function RouteError() {
  const error = useRouteError();
  const updated = isChunkLoadError(error);
  const notFound = isRouteErrorResponse(error) && error.status === 404;

  const title = updated ? 'DevTrack was updated' : notFound ? 'Page not found' : 'Something went wrong';
  const text = updated
    ? 'A newer version is available. Reload to get it. Nothing you saved is lost.'
    : notFound
      ? 'This page does not exist.'
      : 'This page hit an unexpected error. Reloading usually fixes it.';

  return (
    <div className="page-enter flex min-h-svh flex-col items-center justify-center gap-4 px-6 text-center">
      <Logo size={72} glow motion="calm" />
      <h1 className="mt-2 text-2xl font-bold tracking-tight">{title}</h1>
      <p className="max-w-sm text-muted-foreground">{text}</p>
      <div className="flex gap-2">
        <Button onClick={() => window.location.reload()}>
          <RefreshCw /> Reload
        </Button>
        <Button variant="outline" asChild>
          <Link to="/">Go home</Link>
        </Button>
      </div>
    </div>
  );
}
