import { useEffect, useState } from 'react';
import { Outlet, useLocation, useMatches, useNavigation } from 'react-router-dom';
import { cn } from '@/lib/utils';

/**
 * The page under a layout, re-mounted with a short fade-and-rise whenever the path changes.
 * Query-string changes (board filters, ?task=) keep the page as it is, and so do moves between
 * routes that share a `handle.transitionKey` (the log in / create account pop-up).
 */
export function AnimatedOutlet({ className }: { className?: string }) {
  const { pathname } = useLocation();
  const groupKey = useMatches()
    .map((m) => (m.handle as { transitionKey?: string } | undefined)?.transitionKey)
    .find(Boolean);
  return (
    <div key={groupKey ?? pathname} className={cn('page-enter', className)}>
      <Outlet />
    </div>
  );
}

type Phase = 'idle' | 'loading' | 'done';

/**
 * A thin bar along the top of the window while the next page is being downloaded (lazy routes).
 * It waits 120 ms before showing, so instant navigations never flash it.
 */
export function RouteProgress() {
  const busy = useNavigation().state !== 'idle';
  const [phase, setPhase] = useState<Phase>('idle');

  useEffect(() => {
    if (busy) {
      const t = window.setTimeout(() => setPhase('loading'), 120);
      return () => window.clearTimeout(t);
    }
    setPhase((p) => (p === 'loading' ? 'done' : p));
    const t = window.setTimeout(() => setPhase('idle'), 450);
    return () => window.clearTimeout(t);
  }, [busy]);

  return (
    <div
      className="route-progress"
      data-phase={phase}
      role="progressbar"
      aria-hidden={phase === 'idle'}
      aria-label="Loading page"
    />
  );
}
