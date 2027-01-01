/**
 * @mentions in comment bodies. Stored as `@[Display Name](userId)`: the server checks them against the
 * project's members (backend/src/utils/mentions.ts uses the same pattern).
 *
 * In the comment box people see plain `@Name`; the box remembers who was picked (name -> id) and
 * `toStored` turns those names into mentions when the comment is sent.
 */

const MENTION_SOURCE = '@\\[([^\\]\\n]{1,100})\\]\\(([a-f0-9]{24})\\)';

export type BodyPart = { text: string } | { userId: string; name: string };

/** The body as text pieces and mentions, in order. */
export function splitMentions(body: string): BodyPart[] {
  const parts: BodyPart[] = [];
  let last = 0;
  for (const m of body.matchAll(new RegExp(MENTION_SOURCE, 'g'))) {
    if (m.index > last) parts.push({ text: body.slice(last, m.index) });
    parts.push({ name: m[1]!, userId: m[2]! });
    last = m.index + m[0].length;
  }
  if (last < body.length) parts.push({ text: body.slice(last) });
  return parts;
}

/** A stored body as editable text (`@Name`) plus who its names point to. */
export function toEditable(body: string): { text: string; picked: Map<string, string> } {
  const picked = new Map<string, string>();
  const text = splitMentions(body)
    .map((part) => {
      if ('text' in part) return part.text;
      picked.set(part.name, part.userId);
      return `@${part.name}`;
    })
    .join('');
  return { text, picked };
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Turns `@Name` for each picked name into a stored mention. Longest names first ("Priya M" vs "Priya"). */
export function toStored(text: string, picked: Map<string, string>): string {
  const names = [...picked.keys()].sort((a, b) => b.length - a.length);
  if (names.length === 0) return text;
  // Not in the middle of a word or an email address, and not followed by more of a name.
  const pattern = new RegExp(`(^|[^\\w@])@(${names.map(escapeRegExp).join('|')})(?![\\w])`, 'g');
  return text.replace(pattern, (_m, before: string, name: string) => `${before}@[${name}](${picked.get(name)})`);
}

/** The `@query` being typed just before the caret, or null. An email like me@x doesn't count. */
export function mentionQuery(text: string, caret: number): { query: string; start: number } | null {
  const match = /(^|\s)@([^\s@]{0,30})$/.exec(text.slice(0, caret));
  if (!match) return null;
  return { query: match[2]!, start: caret - match[2]!.length - 1 };
}
