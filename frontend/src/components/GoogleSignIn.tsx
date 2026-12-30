import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GOOGLE_SIGN_IN_URL } from '@/services/auth';

function GoogleLogo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4">
      <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.81z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.72-4.95H1.27v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.38-2.29v-3.1H1.27a12 12 0 0 0 0 10.78l4.01-3.1z" />
      <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.6 4.59 1.8l3.44-3.45A11.5 11.5 0 0 0 12 0 12 12 0 0 0 1.27 6.61l4.01 3.1C6.22 6.88 8.87 4.77 12 4.77z" />
    </svg>
  );
}

/** An "or" divider plus the "Continue with Google" button, shown below the email form. */
export function GoogleSignIn() {
  const [redirecting, setRedirecting] = useState(false);

  return (
    <>
      <div className="flex items-center gap-3 text-xs uppercase text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        or
        <span className="h-px flex-1 bg-border" />
      </div>

      <Button
        asChild
        variant="outline"
        className="w-full"
        aria-disabled={redirecting}
        onClick={() => setRedirecting(true)}
      >
        <a href={GOOGLE_SIGN_IN_URL}>
          {redirecting ? <Loader2 className="animate-spin" /> : <GoogleLogo />}
          Continue with Google
        </a>
      </Button>
    </>
  );
}

/** Messages for the ?error=... values the server's Google callback can redirect with. */
export const GOOGLE_ERROR_MESSAGES: Record<string, string> = {
  google_cancelled: 'Google sign-in was cancelled.',
  google_failed: 'Google sign-in failed. Please try again.',
  google_email_unverified: 'Your Google account email is not verified.',
  google_not_configured: 'Google sign-in is not set up on this server yet.',
};
