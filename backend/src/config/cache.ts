import { createClient, type RedisClientType } from 'redis';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

/**
 * A small key-value cache: Redis when REDIS_URL is set, an in-memory map in tests, and nothing at
 * all otherwise. The cache only ever speeds things up: if Redis is down or slow, every call
 * quietly behaves like a miss and the request goes to MongoDB as usual.
 */
export interface CacheStore {
  readonly kind: 'redis' | 'memory';
  get(key: string): Promise<string | null>;
  /** Several keys in one round trip. */
  mget(keys: string[]): Promise<(string | null)[]>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  /** Adds 1 and returns the new value (starts at 1). */
  incr(key: string, ttlSeconds: number): Promise<number>;
  close(): Promise<void>;
}

class MemoryStore implements CacheStore {
  readonly kind = 'memory' as const;
  private entries = new Map<string, { value: string; expires: number }>();

  async get(key: string) {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expires < Date.now()) {
      this.entries.delete(key);
      return null;
    }
    return entry.value;
  }
  async mget(keys: string[]) {
    return Promise.all(keys.map((k) => this.get(k)));
  }
  async set(key: string, value: string, ttlSeconds: number) {
    this.entries.set(key, { value, expires: Date.now() + ttlSeconds * 1000 });
  }
  async incr(key: string, ttlSeconds: number) {
    const next = Number((await this.get(key)) ?? 0) + 1;
    await this.set(key, String(next), ttlSeconds);
    return next;
  }
  async close() {
    this.entries.clear();
  }
}

/** Every Redis call gives up after this long: a slow cache must not slow the API down. */
const REDIS_TIMEOUT_MS = env.REDIS_TIMEOUT_MS;
/** After this many failed calls in a row, skip Redis for BREAKER_PAUSE_MS instead of waiting on it. */
const BREAKER_FAILURES = 3;
const BREAKER_PAUSE_MS = 60_000;

let failuresInARow = 0;
let pausedUntil = 0;

async function withTimeout<T>(promise: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    const result = await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Redis timeout')), REDIS_TIMEOUT_MS);
      }),
    ]);
    failuresInARow = 0;
    return result;
  } catch (err) {
    failuresInARow += 1;
    if (failuresInARow >= BREAKER_FAILURES && pausedUntil < Date.now()) {
      pausedUntil = Date.now() + BREAKER_PAUSE_MS;
      logger.warn(`Cache: Redis is too slow or failing (${(err as Error).message}); skipping it for ${BREAKER_PAUSE_MS / 1000}s`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

class RedisStore implements CacheStore {
  readonly kind = 'redis' as const;
  constructor(private client: RedisClientType) {}

  async get(key: string) {
    return withTimeout(this.client.get(key));
  }
  async mget(keys: string[]) {
    return withTimeout(this.client.mGet(keys));
  }
  async set(key: string, value: string, ttlSeconds: number) {
    await withTimeout(this.client.set(key, value, { expiration: { type: 'EX', value: ttlSeconds } }));
  }
  async incr(key: string, ttlSeconds: number) {
    const [value] = await withTimeout(this.client.multi().incr(key).expire(key, ttlSeconds).exec());
    return Number(value);
  }
  async close() {
    await this.client.quit().catch(() => {});
  }
}

let store: CacheStore | null = env.NODE_ENV === 'test' && !env.REDIS_URL ? new MemoryStore() : null;
let redisReady = false;

/** The cache, or null when there is none (or Redis is not connected, or paused for being slow). */
export function getCache(): CacheStore | null {
  if (store?.kind === 'redis' && (!redisReady || pausedUntil > Date.now())) return null;
  return store;
}

/** What /health reports. */
export function cacheStatus(): 'redis' | 'memory' | 'unavailable' | 'paused' | 'off' {
  if (!store) return 'off';
  if (store.kind === 'redis') return !redisReady ? 'unavailable' : pausedUntil > Date.now() ? 'paused' : 'redis';
  return 'memory';
}

/** Called once at startup. Never throws or waits: without Redis the API simply runs uncached. */
export function connectCache(): void {
  if (!env.REDIS_URL) {
    logger.info('Cache: off (REDIS_URL not set)');
    return;
  }
  const client = createClient({
    url: env.REDIS_URL,
    // Fail fast while disconnected instead of queueing commands (which would hang requests).
    disableOfflineQueue: true,
    socket: { connectTimeout: 5000, reconnectStrategy: (retries) => Math.min(retries * 500, 10_000) },
  }) as RedisClientType;
  client.on('ready', () => {
    redisReady = true;
    logger.info('Cache: connected to Redis');
  });
  client.on('end', () => (redisReady = false));
  client.on('error', (err: Error) => {
    if (redisReady) logger.warn('Cache: Redis error, running uncached until it is back:', err.message);
    redisReady = false;
  });
  store = new RedisStore(client);
  // Not awaited: while Redis is unreachable, connect() keeps retrying and never settles. The API
  // starts right away, uncached, and uses the cache from the moment Redis is ready.
  client.connect().catch((err: Error) => logger.warn('Cache: could not reach Redis, running uncached:', err.message));
  let warned = false;
  client.on('reconnecting', () => {
    if (!warned) logger.warn('Cache: Redis not reachable yet, running uncached and retrying');
    warned = true;
  });
}

export async function disconnectCache(): Promise<void> {
  await store?.close();
  redisReady = false;
}
