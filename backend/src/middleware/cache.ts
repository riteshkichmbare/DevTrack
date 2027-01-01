import type { RequestHandler, Response } from 'express';
import { getCache } from '../config/cache.js';
import { logger } from '../utils/logger.js';

/*
 * Response caching for read-heavy organization endpoints (dashboard summary, insights, project
 * list), with one simple invalidation rule:
 *
 *   Every cache key contains the organization's version number. Any successful change inside the
 *   organization bumps that number BEFORE its response is sent, so the next read (including the
 *   refetch the client makes after the change) misses and reads fresh data from MongoDB.
 *
 * Keys also contain the user and the full URL: responses carry per-user fields (canManage,
 * assignedToMe), so users never share an entry. TTLs are a backstop for changes made outside
 * the organization routes (a profile rename, a deleted account).
 */

const VERSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const versionKey = (orgId: string) => `devtrack:org:${orgId}:v`;

/** What is stored: the organization version it was read at, and the response body. */
type Entry = { v: string; b: string };

/** Makes every cached read for this organization stale. */
export async function invalidateOrganizationCache(orgId: string): Promise<void> {
  const cache = getCache();
  if (!cache) return;
  try {
    await cache.incr(versionKey(orgId), VERSION_TTL_SECONDS);
  } catch (err) {
    logger.warn('Cache: could not invalidate organization', orgId, (err as Error).message);
  }
}

/**
 * Caches a successful JSON response for `ttlSeconds`. Use after requireOrgMember on GET routes.
 * Sets X-Cache: HIT or MISS.
 */
export function cacheResponse(ttlSeconds: number): RequestHandler {
  return async (req, res, next) => {
    const cache = getCache();
    const orgId = req.organization?._id ? String(req.organization._id) : null;
    if (!cache || !orgId || !req.user || req.method !== 'GET') return next();

    // The version and the entry come back in ONE round trip; the entry counts only if it was
    // stored at the current version.
    const key = `devtrack:org:${orgId}:u:${String(req.user._id)}:${req.originalUrl}`;
    let version: string;
    try {
      const [storedVersion, raw] = await cache.mget([versionKey(orgId), key]);
      version = storedVersion ?? '0';
      const entry = raw ? (JSON.parse(raw) as Entry) : null;
      if (entry && entry.v === version) {
        res.set('X-Cache', 'HIT').type('application/json').send(entry.b);
        return;
      }
    } catch (err) {
      logger.warn('Cache: read failed, serving uncached:', (err as Error).message);
      return next();
    }

    res.set('X-Cache', 'MISS');
    const json = res.json.bind(res) as Response['json'];
    res.json = ((body: unknown) => {
      if (res.statusCode === 200) {
        const entry: Entry = { v: version, b: JSON.stringify(body) };
        cache.set(key, JSON.stringify(entry), ttlSeconds).catch(() => {});
      }
      return json(body);
    }) as Response['json'];
    next();
  };
}

/**
 * On every write (POST/PUT/PATCH/DELETE) under an organization: bump its cache version when the
 * request succeeds, and before the response leaves, so a refetch right after can never see
 * stale data. Use right after requireOrgMember.
 */
export const invalidateCacheOnWrite: RequestHandler = (req, res, next) => {
  const orgId = req.organization?._id ? String(req.organization._id) : null;
  if (!orgId || req.method === 'GET' || req.method === 'HEAD' || !getCache()) return next();

  const end = res.end.bind(res) as (...args: unknown[]) => Response;
  let done = false;
  res.end = ((...args: unknown[]) => {
    if (done || res.statusCode >= 400) return end(...args);
    done = true;
    void invalidateOrganizationCache(orgId).finally(() => end(...args));
    return res;
  }) as Response['end'];
  next();
};
