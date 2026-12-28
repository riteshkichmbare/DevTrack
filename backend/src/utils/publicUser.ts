import type { Types } from 'mongoose';

/** The only user fields other people may see (never passwords, tokens or settings). */
export const PUBLIC_USER_FIELDS = 'name email avatarUrl';

export type PublicUser = { _id: Types.ObjectId; name: string; email: string; avatarUrl?: string | null };

export function toPerson(user: PublicUser) {
  return { userId: String(user._id), name: user.name, email: user.email, avatarUrl: user.avatarUrl ?? null };
}

/** A populated user field, or null if it is empty or the account was deleted. */
export function toPersonOrNull(value: unknown) {
  const user = value as PublicUser | null | undefined;
  return user && typeof user === 'object' && 'name' in user ? toPerson(user) : null;
}
