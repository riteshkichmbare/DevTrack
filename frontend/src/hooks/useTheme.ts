import { useSyncExternalStore } from 'react';
import { getThemePrefs, resolveMode, setThemePrefs, subscribeTheme } from '@/lib/theme';

/** The saved appearance, the mode actually showing (light or dark), and a setter. */
export function useTheme() {
  const prefs = useSyncExternalStore(subscribeTheme, getThemePrefs, getThemePrefs);
  return { ...prefs, resolvedMode: resolveMode(prefs.mode), setTheme: setThemePrefs };
}
