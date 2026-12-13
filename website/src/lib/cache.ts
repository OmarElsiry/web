import crypto from 'node:crypto';

export const CACHE_TAGS = {
  PRODUCTS: 'products',
  CATEGORIES: 'categories',
  INVENTORY: 'inventory',
  LOCATIONS: 'locations',
  DASHBOARD: 'dashboard',
  CUSTOMERS: 'customers',
  INVOICES: 'invoices',
  DEBTS: 'debts',
  REFUNDS: 'refunds',
  EXPENSES: 'expenses',
  USERS: 'users',
  TRANSACTIONS: 'transactions',
  AUDIT: 'audit',
  SUPPLIERS: 'suppliers',
} as const;

export interface CacheStats {
  size: number;
  maxEntries: number;
  hits: number;
  misses: number;
  coalesced: number;
  evictions: number;
  invalidations: number;
  hitRatePercent: number;
}

export interface LruCacheOptions {
  maxEntries?: number;
  defaultTtlMs?: number;
  now?: () => number;
}

export interface CacheSetOptions {
  ttlMs?: number;
  tags?: string[];
}

interface InternalEntry<T> {
  value: T;
  tags: Set<string>;
  expiresAt: number;
}

export function buildCacheKey(params: {
  namespace: string;
  userScope?: string;
  query?: Record<string, string | number | boolean | undefined | null>;
}): string {
  const scope = params.userScope ?? 'global';
  const scopeToken =
    scope === 'global' || scope === 'public'
      ? scope
      : crypto.createHash('sha256').update(scope).digest('hex').slice(0, 16);

  const sortedQuery = Object.entries(params.query ?? {})
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');

  return sortedQuery
    ? `${params.namespace}:${scopeToken}:${sortedQuery}`
    : `${params.namespace}:${scopeToken}`;
}

/**
 * Bounded in-memory LRU cache with per-entry TTL, tag/prefix invalidation,
 * and single-flight request coalescing to eliminate redundant database queries.
 */
export class LruCache<T = unknown> {
  private readonly store = new Map<string, InternalEntry<T>>();
  private readonly inFlight = new Map<string, { promise: Promise<T>; tags: readonly string[] }>();
  private readonly maxEntries: number;
  private readonly defaultTtlMs: number;
  private readonly now: () => number;

  private hits = 0;
  private misses = 0;
  private coalesced = 0;
  private evictions = 0;
  private invalidations = 0;

  constructor(options: LruCacheOptions = {}) {
    this.maxEntries = Math.max(1, options.maxEntries ?? 500);
    this.defaultTtlMs = Math.max(100, options.defaultTtlMs ?? 30_000);
    this.now = options.now ?? (() => Date.now());
  }

  public get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }

    if (this.now() >= entry.expiresAt) {
      this.store.delete(key);
      this.misses += 1;
      return undefined;
    }

    // Refresh recency order (LRU sits at the front of the Map)
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits += 1;
    return entry.value;
  }

  public set(key: string, value: T, options: CacheSetOptions = {}): void {
    const current = this.now();
    const ttlMs = Math.max(100, options.ttlMs ?? this.defaultTtlMs);
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      for (const [existingKey, existingEntry] of this.store.entries()) {
        if (current >= existingEntry.expiresAt) {
          this.store.delete(existingKey);
        }
      }
      if (this.store.size >= this.maxEntries) {
        const oldestKey = this.store.keys().next().value;
        if (oldestKey !== undefined) {
          this.store.delete(oldestKey);
          this.evictions += 1;
        }
      }
    }

    this.store.set(key, {
      value,
      tags: new Set(options.tags ?? []),
      expiresAt: current + ttlMs,
    });
  }

  public async getOrSet<V extends T>(
    key: string,
    loader: () => Promise<V>,
    options: CacheSetOptions = {},
  ): Promise<{ value: V; cacheStatus: 'HIT' | 'MISS' | 'COALESCED' }> {
    // Live financial reads must see commits made by the other deployment.
    if (options.ttlMs === 0) return { value: await loader(), cacheStatus: 'MISS' };
    const existing = this.get(key);
    if (existing !== undefined) {
      return { value: existing as V, cacheStatus: 'HIT' };
    }

    const pending = this.inFlight.get(key);
    if (pending) {
      this.coalesced += 1;
      const value = (await pending.promise) as V;
      return { value, cacheStatus: 'COALESCED' };
    }

    const promise = loader()
      .then((loaded) => {
        // Invalidated reads may finish after a mutation or a newer read.
        if (this.inFlight.get(key)?.promise === promise) {
          this.set(key, loaded, options);
        }
        return loaded;
      })
      .finally(() => {
        if (this.inFlight.get(key)?.promise === promise) {
          this.inFlight.delete(key);
        }
      });

    this.inFlight.set(key, { promise, tags: [...(options.tags ?? [])] });
    const value = await promise;
    return { value, cacheStatus: 'MISS' };
  }

  public invalidateByTag(tag: string): number {
    let removed = 0;
    for (const [key, entry] of this.store.entries()) {
      if (entry.tags.has(tag)) {
        this.store.delete(key);
        removed += 1;
      }
    }
    for (const [key, pending] of this.inFlight) {
      if (pending.tags.includes(tag)) this.inFlight.delete(key);
    }
    this.invalidations += removed;
    return removed;
  }

  public invalidateTags(tags: readonly string[]): number {
    let total = 0;
    for (const tag of tags) {
      total += this.invalidateByTag(tag);
    }
    return total;
  }

  public invalidateByPrefix(prefix: string): number {
    let removed = 0;
    for (const key of Array.from(this.store.keys())) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
        removed += 1;
      }
    }
    for (const key of this.inFlight.keys()) {
      if (key.startsWith(prefix)) this.inFlight.delete(key);
    }
    this.invalidations += removed;
    return removed;
  }

  public clear(): number {
    const count = this.store.size;
    this.store.clear();
    this.inFlight.clear();
    this.invalidations += count;
    return count;
  }

  public getStats(): CacheStats {
    const current = this.now();
    for (const [key, entry] of this.store.entries()) {
      if (current >= entry.expiresAt) {
        this.store.delete(key);
      }
    }
    const total = this.hits + this.misses;
    return {
      size: this.store.size,
      maxEntries: this.maxEntries,
      hits: this.hits,
      misses: this.misses,
      coalesced: this.coalesced,
      evictions: this.evictions,
      invalidations: this.invalidations,
      hitRatePercent: total > 0 ? Math.round((this.hits / total) * 1000) / 10 : 0,
    };
  }
}

const globalForCache = globalThis as typeof globalThis & { __omarWebCache?: LruCache };

export const appCache: LruCache =
  globalForCache.__omarWebCache ??
  new LruCache({
    maxEntries: Number(process.env.CACHE_MAX_ENTRIES) || 500,
    defaultTtlMs: Number(process.env.CACHE_DEFAULT_TTL_MS) || 30_000,
  });

if (process.env.NODE_ENV !== 'production') {
  globalForCache.__omarWebCache = appCache;
}
