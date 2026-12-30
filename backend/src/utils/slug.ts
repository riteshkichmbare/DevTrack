import { randomBytes } from 'node:crypto';

const MAX_SLUG_LENGTH = 40;

/** Slugs that would clash with frontend routes such as /app/new or /app/settings. */
export const RESERVED_SLUGS = new Set(['o', 'new', 'settings', 'admin', 'api', 'app', 'login', 'register', 'organizations', 'onboarding']);

/** "Café Project #1!" -> "cafe-project-1". Falls back to "org" if nothing usable is left. */
export function slugify(name: string): string {
  const slug = name
    .normalize('NFKD') // split accented letters: "é" -> "e" + accent mark
    .replace(/[\u0300-\u036f]/g, '') // drop the accent marks
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-') // anything else becomes a dash
    .replace(/^-+|-+$/g, '') // no dashes at the ends
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, '');
  return slug || 'org';
}

/** "college-project" -> "college-project-x7k2", used when the plain slug is taken. */
export function withRandomSuffix(slug: string): string {
  return `${slug}-${randomBytes(2).toString('hex')}`;
}
