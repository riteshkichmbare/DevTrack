import { Link, useLocation } from 'react-router-dom';
import { AnimatedOutlet, RouteProgress } from '@/components/PageTransition';
import { Button } from '@/components/ui/button';
import { LogoWithName } from '@/components/Logo';
import { useAuth } from '@/hooks/useAuth';

export function PublicLayout() {
  const { isLoggedIn } = useAuth();
  const onLanding = useLocation().pathname === '/';

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <RouteProgress />
      <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-6 px-6">
          <Link to="/" aria-label="DevTrack home">
            <LogoWithName size={24} />
          </Link>
          {onLanding && (
            <nav aria-label="Sections" className="mr-auto hidden items-center gap-5 text-sm text-muted-foreground sm:flex">
              <a href="#features" className="transition-colors hover:text-foreground">Features</a>
              <a href="#how-it-works" className="transition-colors hover:text-foreground">How it works</a>
              <a href="https://github.com/riteshkichmbare/DevTrack" target="_blank" rel="noreferrer" className="transition-colors hover:text-foreground">
                GitHub
              </a>
            </nav>
          )}
          <nav className="flex items-center gap-1.5">
            {isLoggedIn ? (
              <Button asChild>
                <Link to="/app">Open DevTrack</Link>
              </Button>
            ) : (
              <>
                <Button variant="ghost" asChild>
                  <Link to="/login">Log in</Link>
                </Button>
                <Button asChild>
                  <Link to="/register">Sign up</Link>
                </Button>
              </>
            )}
          </nav>
        </div>
      </header>
      <main className="flex-1">
        <AnimatedOutlet />
      </main>
    </div>
  );
}
