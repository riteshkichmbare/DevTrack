/**
 * Controls the splash screen defined in index.html.
 *
 * The splash stays up until the app is ready (React has rendered and the
 * "who is logged in?" check has finished), so the user never sees a blank page
 * or a loading spinner flash. On the first visit in a browser tab it also stays
 * for a short minimum time so the animation does not just flicker.
 */

const MIN_VISIBLE_MS = 1900; // first load in this tab
const MAX_WAIT_MS = 5000; // never block the app longer than this, even if the API is slow
const FADE_MS = 450; // matches the CSS transition in index.html
const SEEN_KEY = 'devtrack:splash-seen';

const startedAt = performance.now();

function alreadySeenThisSession(): boolean {
  try {
    return sessionStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false; // storage can be blocked (private mode, strict settings)
  }
}

function hideSplash() {
  const splash = document.getElementById('splash');
  if (!splash || splash.classList.contains('splash-hide')) return;

  try {
    sessionStorage.setItem(SEEN_KEY, '1');
  } catch {
    /* ignore */
  }
  splash.classList.add('splash-hide');
  window.setTimeout(() => splash.remove(), FADE_MS);
}

/** Hides the splash once `ready` settles (success or failure), respecting the min/max times. */
export function hideSplashWhenReady(ready: Promise<unknown>) {
  const minVisible = alreadySeenThisSession() ? 0 : MIN_VISIBLE_MS;
  const timeout = new Promise((resolve) => window.setTimeout(resolve, MAX_WAIT_MS));

  void Promise.race([ready.catch(() => undefined), timeout]).then(() => {
    const remaining = Math.max(0, minVisible - (performance.now() - startedAt));
    window.setTimeout(hideSplash, remaining);
  });
}
