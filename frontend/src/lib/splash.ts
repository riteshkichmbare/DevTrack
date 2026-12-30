/**
 * Controls the splash screen defined in index.html.
 *
 * The splash stays up until the app is ready (React has rendered and the
 * "who is logged in?" check has finished), so the user never sees a blank page
 * or a loading spinner flash. On the first visit in a browser tab it also stays
 * for a short minimum time so the animation does not just flicker.
 *
 * On later reloads in the same tab it is hidden unless loading is slow: index.html
 * keeps it invisible for the first SLOW_LOAD_MS, and if the app is ready by then
 * it never appears. If it did appear, it stays for SLOW_MIN_VISIBLE_MS so it
 * fades in and out calmly instead of blinking.
 */

const MIN_VISIBLE_MS = 1900; // first load in this tab
const MAX_WAIT_MS = 5000; // never block the app longer than this, even if the API is slow
const FADE_MS = 450; // matches the CSS transition in index.html
const SEEN_KEY = 'devtrack:splash-seen';
const SLOW_LOAD_MS = 400; // must match the timeout in the inline script in index.html
const SLOW_MIN_VISIBLE_MS = 900; // once a slow-load splash has appeared

// performance.now() counts from when the page started loading, like the timer in index.html.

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
  const seen = alreadySeenThisSession();
  const timeout = new Promise((resolve) => window.setTimeout(resolve, MAX_WAIT_MS));

  void Promise.race([ready.catch(() => undefined), timeout]).then(() => {
    const elapsed = performance.now();
    let minVisible = MIN_VISIBLE_MS;
    if (seen) minVisible = elapsed < SLOW_LOAD_MS ? 0 : SLOW_LOAD_MS + SLOW_MIN_VISIBLE_MS;
    const remaining = Math.max(0, minVisible - elapsed);
    window.setTimeout(hideSplash, remaining);
  });
}
