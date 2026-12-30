/**
 * Stable colours picked from a name, so a label or a person always gets the same colour on every
 * card and every visit, with no colour field stored on the server.
 */
const TONES = [
  'bg-sky-50 text-sky-700 dark:bg-sky-400/10 dark:text-sky-300',
  'bg-violet-50 text-violet-700 dark:bg-violet-400/10 dark:text-violet-300',
  'bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300',
  'bg-pink-50 text-pink-700 dark:bg-pink-400/10 dark:text-pink-300',
  'bg-amber-50 text-amber-800 dark:bg-amber-400/10 dark:text-amber-300',
  'bg-teal-50 text-teal-700 dark:bg-teal-400/10 dark:text-teal-300',
  'bg-indigo-50 text-indigo-700 dark:bg-indigo-400/10 dark:text-indigo-300',
  'bg-orange-50 text-orange-700 dark:bg-orange-400/10 dark:text-orange-300',
] as const;

/** Stronger fills for avatar initials and project dots. */
const SOLIDS = [
  'bg-sky-500',
  'bg-violet-500',
  'bg-emerald-500',
  'bg-pink-500',
  'bg-amber-500',
  'bg-teal-500',
  'bg-indigo-500',
  'bg-orange-500',
] as const;

function hash(text: string): number {
  let h = 0;
  for (const ch of text.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h);
}

/** Pill colours for a task label ("frontend" is always the same colour). */
export const labelTone = (label: string) => TONES[hash(label) % TONES.length];

/** A solid colour for a person's initials or a project's dot. */
export const solidTone = (seed: string) => SOLIDS[hash(seed) % SOLIDS.length];
