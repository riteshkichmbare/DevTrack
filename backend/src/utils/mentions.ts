/**
 * @mentions in comments. A mention is stored in the body as `@[Display Name](userId)`.
 *
 * The server decides who is really mentioned: only project members count, always under their
 * current name. Anything else that looks like a mention (a made-up id, someone outside the project,
 * a real id with someone else's name) is turned into plain `@Name` text, so a comment can never show
 * a highlighted name that isn't who it points to.
 */

/** `@[Name](24-hex id)`. The frontend uses the same pattern. */
export const MENTION_PATTERN = /@\[([^\]\n]{1,100})\]\(([a-f0-9]{24})\)/g;

/** Ids mentioned in `body`, each once, in order of appearance. */
export function mentionedIds(body: string): string[] {
  return [...new Set([...body.matchAll(MENTION_PATTERN)].map((m) => m[2]!))];
}

/**
 * Keeps mentions of `people` (userId -> current name) under their current name and turns every
 * other mention into plain text. Returns the new body and the mentioned members' ids.
 */
export function normalizeMentions(body: string, people: Map<string, string>): { body: string; userIds: string[] } {
  const userIds = new Set<string>();
  const normalized = body.replace(MENTION_PATTERN, (_match, name: string, id: string) => {
    const realName = people.get(id);
    if (realName === undefined) return `@${name}`;
    userIds.add(id);
    // A name can't contain "]" or a line break inside the token.
    return `@[${realName.replace(/[\]\n]/g, ' ').slice(0, 100)}](${id})`;
  });
  return { body: normalized, userIds: [...userIds] };
}

/** The body with mentions as plain `@Name`, for notification excerpts and emails. */
export function mentionsToText(body: string): string {
  return body.replace(MENTION_PATTERN, (_match, name: string) => `@${name}`);
}
