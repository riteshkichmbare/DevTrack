/**
 * Where to go after logging in.
 *
 * ProtectedRoute saves the page a logged-out visitor tried to open (`state.from`), so login can
 * return them there. After a deliberate logout we skip that: logging back in should start fresh
 * at /app, not reopen the page the user left.
 *
 * The flag is only READ during render (React may render twice in development), and is cleared
 * when the user logs in or registers again.
 */
let loggedOutOnPurpose = false;

export function markLoggedOutOnPurpose() {
  loggedOutOnPurpose = true;
}

export function clearLoggedOutOnPurpose() {
  loggedOutOnPurpose = false;
}

export function isLoggedOutOnPurpose(): boolean {
  return loggedOutOnPurpose;
}

/** The single source of truth for the post-login destination (used by LoginPage and GuestRoute). */
export function getPostLoginPath(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from;
  // Only same-app paths, never an outside URL.
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/app';
}

/** An invitation link passes the invited email along (`state.email`), so Login and Register can fill it in. */
export function emailFromState(state: unknown): string {
  const email = (state as { email?: unknown } | null)?.email;
  return typeof email === 'string' ? email : '';
}
