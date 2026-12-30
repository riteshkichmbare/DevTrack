import { lazy, Suspense } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';

// Same chunk the "/" route loads, so it is usually cached already.
const LandingPage = lazy(() => import('@/pages/LandingPage').then((m) => ({ default: m.LandingPage })));

/**
 * Log in, create account, forgot and reset password: the form pops up over the landing page,
 * which stays visible behind a blur. Closing (Esc, clicking outside, the X) goes to "/".
 * Moving between these pages keeps the pop-up open and only swaps the form.
 */
export function AuthModalLayout() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { isLoading } = useAuth();

  return (
    <>
      <Suspense fallback={null}>
        <LandingPage />
      </Suspense>

      {/* Wait for the session check, so a logged-in visitor is redirected without a flash of the form. */}
      {!isLoading && (
        <DialogPrimitive.Root open onOpenChange={(open) => !open && navigate('/')}>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-background/45 p-4 backdrop-blur-md data-open:animate-in data-open:fade-in-0">
              <DialogPrimitive.Content
                // Focus the pop-up itself, not the email box: leaving an untouched box would show
                // "Email is required" (and shift the form) before the visitor typed anything.
                onOpenAutoFocus={(e) => {
                  e.preventDefault();
                  (e.currentTarget as HTMLElement).focus();
                }}
                className="relative w-full max-w-sm outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-open:slide-in-from-bottom-2"
              >
                <div key={pathname} className="page-enter">
                  <Outlet />
                </div>
                <DialogPrimitive.Close asChild>
                  <Button variant="ghost" size="icon-sm" className="absolute top-3 right-3 text-muted-foreground">
                    <XIcon />
                    <span className="sr-only">Close</span>
                  </Button>
                </DialogPrimitive.Close>
              </DialogPrimitive.Content>
            </DialogPrimitive.Overlay>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
      )}
    </>
  );
}
