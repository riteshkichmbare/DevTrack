/**
 * In-browser fake database for the organization API (development only).
 * Each user has their own list, so two test accounts never see each other's organizations.
 * Saved in localStorage so data survives a page refresh.
 * Reset from the browser console: __devtrackMocks.reset()
 */
import type { Organization, OrgRole } from '@/types/organization';

const KEY = 'devtrack:mock-db';

/** Organizations per user id. */
type MockDb = { byUser: Record<string, Organization[]> };

function load(): MockDb {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<MockDb>) : null;
    if (parsed?.byUser) return parsed as MockDb;
  } catch {
    /* fall through to an empty db */
  }
  return { byUser: {} };
}

function save(db: MockDb) {
  localStorage.setItem(KEY, JSON.stringify(db));
}

function slugify(name: string, taken: Set<string>): string {
  const base =
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50) || 'org';
  let slug = base;
  for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
  return slug;
}

function newId(): string {
  // 24 hex chars, shaped like a MongoDB ObjectId.
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
}

export const mockDb = {
  list(userId: string): Organization[] {
    return load().byUser[userId] ?? [];
  },
  get(userId: string, id: string): Organization | undefined {
    return this.list(userId).find((o) => o.id === id);
  },
  create(userId: string, name: string, role: OrgRole = 'owner'): Organization {
    const db = load();
    const orgs = (db.byUser[userId] ??= []);
    const now = new Date().toISOString();
    const org: Organization = {
      id: newId(),
      name,
      slug: slugify(name, new Set(Object.values(db.byUser).flat().map((o) => o.slug))),
      role,
      createdAt: now,
      updatedAt: now,
    };
    orgs.push(org);
    save(db);
    return org;
  },
  rename(userId: string, id: string, name: string): Organization | undefined {
    const db = load();
    const org = db.byUser[userId]?.find((o) => o.id === id);
    if (!org) return undefined;
    org.name = name;
    org.updatedAt = new Date().toISOString();
    save(db);
    return org;
  },
  reset() {
    localStorage.removeItem(KEY);
  },
};
