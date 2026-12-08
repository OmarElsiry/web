/**
 * Lightweight client-side Stale-While-Revalidate (SWR) cache with tag invalidation
 * and in-flight request deduplication for instantaneous Android tab transitions.
 */

export const MOBILE_CACHE_TAGS = {
  DASHBOARD: 'dashboard',
  SALES: 'sales',
  INVOICES: 'invoices',
  REFUNDS: 'refunds',
  INVENTORY: 'inventory',
  PRODUCTS: 'products',
  CATEGORIES: 'categories',
  STOCKTAKE: 'stocktake',
  MOVEMENTS: 'movements',
  INCOMING: 'incoming',
  LOCATIONS: 'locations',
  CUSTOMERS: 'customers',
  DEBTS: 'debts',
  ANALYTICS: 'analytics',
  PROFITS: 'profits',
  EXPENSES: 'expenses',
  STAFF: 'staff',
  USERS: 'users',
  LOGS: 'logs',
  USER_SESSION: 'user_session',
  SUPPLIERS: 'suppliers',
} as const;

export type MobileCacheTag = (typeof MOBILE_CACHE_TAGS)[keyof typeof MOBILE_CACHE_TAGS];

interface CacheEntry<T> {
  value: T;
  tags: Set<string>;
  updatedAt: number;
  ttlMs: number;
}

export interface FetchCacheOptions {
  ttlMs?: number;
  tags?: string[];
  force?: boolean;
}

export class MobileClientCache {
  private readonly entries = new Map<string, CacheEntry<unknown>>();
  private readonly inFlight = new Map<string, { promise: Promise<unknown>; tags: readonly string[] }>();
  private readonly now: () => number;
  private readonly maxEntries: number;
  private evictions = 0;

  constructor(now?: () => number, maxEntries = 80) {
    this.now = now ?? (() => Date.now());
    this.maxEntries = Math.max(1, maxEntries);
  }

  /**
   * Returns cached value immediately if present (even if stale) so UI renders in 0ms.
   */
  public peek<T>(key: string): T | undefined {
    const entry = this.entries.get(key);
    return entry ? (entry.value as T) : undefined;
  }

  public isFresh(key: string): boolean {
    const entry = this.entries.get(key);
    if (!entry) return false;
    return this.now() - entry.updatedAt < entry.ttlMs;
  }

  private pruneExpired(): number {
    const current = this.now();
    let purged = 0;
    for (const [key, entry] of this.entries.entries()) {
      if (current - entry.updatedAt >= entry.ttlMs) {
        this.entries.delete(key);
        purged += 1;
      }
    }
    return purged;
  }

  public set<T>(key: string, value: T, options: { ttlMs?: number; tags?: string[] } = {}): void {
    if (this.entries.has(key)) {
      this.entries.delete(key);
    } else if (this.entries.size >= this.maxEntries) {
      this.pruneExpired();
      if (this.entries.size >= this.maxEntries) {
        const oldestKey = this.entries.keys().next().value;
        if (oldestKey !== undefined) {
          this.entries.delete(oldestKey);
          this.evictions += 1;
        }
      }
    }

    this.entries.set(key, {
      value,
      tags: new Set(options.tags ?? []),
      updatedAt: this.now(),
      ttlMs: Math.max(500, options.ttlMs ?? 30_000),
    });
  }

  /**
   * Fetches data with single-flight deduplication and TTL caching.
   * When fresh and not forced, resolves immediately from memory with zero network traffic.
   */
  public async getOrFetch<T>(
    key: string,
    fetcher: () => Promise<T>,
    options: FetchCacheOptions = {},
  ): Promise<T> {
    if (!options.force && this.isFresh(key)) {
      const entry = this.entries.get(key)!;
      // Touch LRU position
      this.entries.delete(key);
      this.entries.set(key, entry);
      return entry.value as T;
    }

    const existing = this.inFlight.get(key);
    if (existing && !options.force) {
      return existing.promise as Promise<T>;
    }

    const promise = fetcher()
      .then((result) => {
        // A superseded request must not restore old data after a write or sign-out.
        if (this.inFlight.get(key)?.promise === promise) {
          this.set(key, result, { ttlMs: options.ttlMs, tags: options.tags });
        }
        return result;
      })
      .finally(() => {
        if (this.inFlight.get(key)?.promise === promise) {
          this.inFlight.delete(key);
        }
      });

    this.inFlight.set(key, { promise, tags: [...(options.tags ?? [])] });
    return promise;
  }

  /**
   * Marks entries matching any given tag as deleted so subsequent visits fetch fresh data.
   */
  public invalidateTags(tags: string[]): number {
    if (tags.length === 0) return 0;
    const tagSet = new Set(tags);
    let removed = 0;
    for (const [key, entry] of this.entries.entries()) {
      for (const t of entry.tags) {
        if (tagSet.has(t)) {
          this.entries.delete(key);
          removed += 1;
          break;
        }
      }
    }
    for (const [key, pending] of this.inFlight) {
      if (pending.tags.some((tag) => tagSet.has(tag))) this.inFlight.delete(key);
    }
    return removed;
  }

  public clear(): void {
    this.entries.clear();
    this.inFlight.clear();
  }

  public size(): number {
    return this.entries.size;
  }

  public getStats() {
    return {
      size: this.entries.size,
      maxEntries: this.maxEntries,
      evictions: this.evictions,
      inFlight: this.inFlight.size,
    };
  }
}

export const mobileCache = new MobileClientCache();
