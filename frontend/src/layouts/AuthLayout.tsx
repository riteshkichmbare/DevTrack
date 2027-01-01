import { Link, Outlet, useLocation } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LogoWithName } from '@/components/Logo';
import { RouteProgress } from '@/components/PageTransition';
import { ThemeToggle } from '@/components/landing/SiteNav';
import { AuthShowcase } from '@/components/auth/AuthShowcase';
import { AuthPreviewProvider } from '@/components/auth/authPreview';

/**
 * Log in, sign up, forgot and reset password: full pages with a live brand panel on the left
 * (from large screens up) and the form on the right. Moving between them swaps only the form.
 */
export function AuthLayout() {
  const { pathname } = useLocation();

  return (
    <AuthPreviewProvider>
      <div className="grid min-h-svh bg-background lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]">
        <RouteProgress />
        <AuthShowcase variant={pathname === '/register' ? 'register' : 'login'} />

        <div className="auth-side relative isolate flex min-h-svh flex-col overflow-hidden px-5 py-3 sm:px-10">
          <div aria-hidden className="auth-side-glow" />
          <header className="flex items-center justify-between gap-4">
            <Link to="/" aria-label="DevTrack home" className="rounded-md">
              <LogoWithName size={26} />
            </Link>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" asChild className="text-muted-foreground">
                <Link to="/">
                  <ArrowLeft aria-hidden />
                  Home
                </Link>
              </Button>
              <ThemeToggle />
            </div>
          </header>

          <main className="flex flex-1 items-center justify-center py-3">
            <div key={pathname} className="page-enter auth-form auth-box w-full max-w-[440px]">
              <Outlet />
            </div>
          </main>

          <footer className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
            <span>© {new Date().getFullYear()} DevTrack</span>
            <nav aria-label="Legal" className="flex gap-4">
              <Link to="/privacy" className="hover:text-foreground">
                Privacy
              </Link>
              <Link to="/terms" className="hover:text-foreground">
                Terms
              </Link>
            </nav>
          </footer>
        </div>
      </div>
    </AuthPreviewProvider>
  );
}
