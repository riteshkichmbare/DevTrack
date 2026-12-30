/**
 * Appearance: light / dark / system mode and an accent colour, chosen in Settings > Appearance.
 * Saved per browser in localStorage. index.html applies the same saved value before the first
 * paint (keep the key and attribute names there in step with this file), so pages never flash
 * the wrong theme.
 */
export const THEME_STORAGE_KEY = 'devtrack-theme';

export const THEME_MODES = ['light', 'dark', 'system'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

/** Swatch colours match --accent-light / --accent-dark in index.css. */
export const ACCENTS = [
  { id: 'cobalt', name: 'Cobalt', light: '#1f6feb', dark: '#5b9bff' },
  { id: 'violet', name: 'Violet', light: '#6d3fe0', dark: '#a98bff' },
  { id: 'emerald', name: 'Emerald', light: '#047857', dark: '#3dd9a4' },
  { id: 'rose', name: 'Rose', light: '#d61f55', dark: '#ff7aa2' },
  { id: 'sunset', name: 'Sunset', light: '#c2410c', dark: '#ff9a5c' },
  { id: 'graphite', name: 'Graphite', light: '#2f3b52', dark: '#c7d0e0' },
] as const;
export type AccentId = (typeof ACCENTS)[number]['id'];

export type ThemePrefs = { mode: ThemeMode; accent: AccentId };
export const DEFAULT_THEME: ThemePrefs = { mode: 'light', accent: 'cobalt' };

const isMode = (v: unknown): v is ThemeMode => THEME_MODES.includes(v as ThemeMode);
const isAccent = (v: unknown): v is AccentId => ACCENTS.some((a) => a.id === v);

export function readThemePrefs(): ThemePrefs {
  try {
    const saved = JSON.parse(localStorage.getItem(THEME_STORAGE_KEY) ?? 'null') as Partial<ThemePrefs> | null;
    return {
      mode: isMode(saved?.mode) ? saved.mode : DEFAULT_THEME.mode,
      accent: isAccent(saved?.accent) ? saved.accent : DEFAULT_THEME.accent,
    };
  } catch {
    return DEFAULT_THEME; // private window or blocked storage: just use the default
  }
}

function saveThemePrefs(prefs: ThemePrefs) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Not saved, but still applied for this visit.
  }
}

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)');

export function resolveMode(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') return darkQuery().matches ? 'dark' : 'light';
  return mode;
}

/** Puts the theme on <html>: the `dark` class, data-accent, and the browser bar colour. */
export function applyTheme(prefs: ThemePrefs, { animate = false } = {}) {
  const root = document.documentElement;
  const dark = resolveMode(prefs.mode) === 'dark';

  if (animate) {
    root.classList.add('theme-transition');
    window.setTimeout(() => root.classList.remove('theme-transition'), 250);
  }
  root.classList.toggle('dark', dark);
  root.dataset.accent = prefs.accent;

  const accent = ACCENTS.find((a) => a.id === prefs.accent) ?? ACCENTS[0];
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b1120' : accent.light);
}

// --- A tiny store, so every component using useTheme() updates together ---------------------

let current: ThemePrefs | null = null;
const listeners = new Set<() => void>();

export function getThemePrefs(): ThemePrefs {
  current ??= readThemePrefs();
  return current;
}

export function setThemePrefs(change: Partial<ThemePrefs>) {
  current = { ...getThemePrefs(), ...change };
  saveThemePrefs(current);
  applyTheme(current, { animate: true });
  listeners.forEach((notify) => notify());
}

export function subscribeTheme(notify: () => void) {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

/** Call once at startup: applies the saved theme and follows the OS while the mode is "system". */
export function initTheme() {
  applyTheme(getThemePrefs());
  darkQuery().addEventListener('change', () => {
    if (getThemePrefs().mode !== 'system') return;
    applyTheme(getThemePrefs(), { animate: true });
    listeners.forEach((notify) => notify());
  });
}
