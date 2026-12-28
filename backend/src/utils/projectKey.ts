/**
 * Project keys are the prefix of task keys (Week 4): project "DT" -> tasks DT-1, DT-2...
 * 2-6 characters, uppercase letters and digits, starting with a letter. Unique per organization.
 */
export const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9]{1,5}$/;

const MAX_LENGTH = 6;

/**
 * A readable key from a project name:
 *   "DevTrack Mobile" -> "DM"   (initials of several words)
 *   "Website"         -> "WEB"  (start of a single word)
 *   "2024 Launch"     -> "LAU"  (leading number-only words are skipped: keys start with a letter)
 */
export function suggestKey(name: string): string {
  const words = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean);

  // Keys must start with a letter: drop leading words that are only digits.
  while (words.length > 0 && /^[0-9]+$/.test(words[0]!)) words.shift();
  if (words.length === 0) return 'PRJ';

  // Several words: their initials (up to 4). One word: its first 3 characters.
  const key = words.length >= 2 ? words.map((w) => w[0]).join('').slice(0, 4) : words[0]!.slice(0, 3);
  // A one-letter word ("X") is too short for a key: pad it.
  return key.length >= 2 ? key : `${key}X`;
}

/** "WEB" -> "WEB2", "WEB3"... (shortened if needed so it stays within 6 characters). */
export function keyWithNumber(key: string, n: number): string {
  const suffix = String(n);
  return key.slice(0, MAX_LENGTH - suffix.length) + suffix;
}
