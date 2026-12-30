import { Link } from 'react-router-dom';
import { AnimatedOutlet, RouteProgress } from '@/components/PageTransition';
import { Button } from '@/components/ui/button';
import { LogoWithName } from '@/components/Logo';
import { useAuth } from '@/hooks/useAuth';

export function PublicLayout() {
  const { isLoggedIn } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <RouteProgress />
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Link to="/" aria-label="DevTrack home">
            <LogoWithName size={34} />
          </Link>
          <nav className="flex items-center gap-2">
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
                  <Link to="/register">Get started</Link>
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
