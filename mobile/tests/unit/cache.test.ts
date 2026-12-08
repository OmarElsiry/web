import test from 'node:test';
import assert from 'node:assert/strict';
import { LruCache, buildCacheKey, CACHE_TAGS } from '../../src/lib/cache';

test('buildCacheKey produces deterministic sorted keys and hashes user scopes', () => {
  const k1 = buildCacheKey({
    namespace: 'reports:debts',
    query: { z: '2', a: '1', empty: '', omitted: undefined, nil: null },
  });
  const k2 = buildCacheKey({
    namespace: 'reports:debts',
    query: { a: '1', z: '2' },
  });
  assert.equal(k1, k2);
  assert.equal(k1, 'reports:debts:global:a=1&z=2');

  const scoped = buildCacheKey({
    namespace: 'dashboard',
    userScope: 'user-secret-id-123',
  });
  assert.ok(scoped.startsWith('dashboard:'));
  assert.ok(!scoped.includes('user-secret-id-123'));
});

test('LruCache enforces TTL expiration and LRU eviction order', () => {
  let fakeNow = 1_000_000;
  const cache = new LruCache<string>({
    maxEntries: 2,
    defaultTtlMs: 5_000,
    now: () => fakeNow,
  });

  cache.set('k1', 'v1', { tags: [CACHE_TAGS.PRODUCTS] });
  cache.set('k2', 'v2', { tags: [CACHE_TAGS.INVENTORY] });

  // Touch k1 so k2 becomes least-recently used
  assert.equal(cache.get('k1'), 'v1');

  // Inserting k3 should evict k2
  cache.set('k3', 'v3', { tags: [CACHE_TAGS.PRODUCTS] });
  assert.equal(cache.get('k2'), undefined);
  assert.equal(cache.get('k1'), 'v1');
  assert.equal(cache.get('k3'), 'v3');

  // Advance past TTL
  fakeNow += 5_001;
  assert.equal(cache.get('k1'), undefined);
  assert.equal(cache.get('k3'), undefined);

  const stats = cache.getStats();
  assert.equal(stats.evictions, 1);
  assert.equal(stats.size, 0);
});

test('LruCache getOrSet coalesces concurrent single-flight requests', async () => {
  const cache = new LruCache<number>({ maxEntries: 10, defaultTtlMs: 10_000 });
  let loaderCalls = 0;

  const loader = async () => {
    loaderCalls += 1;
    await new Promise((r) => setTimeout(r, 25));
    return 42;
  };

  const [r1, r2, r3] = await Promise.all([
    cache.getOrSet('expensive', loader, { tags: [CACHE_TAGS.DASHBOARD] }),
    cache.getOrSet('expensive', loader, { tags: [CACHE_TAGS.DASHBOARD] }),
    cache.getOrSet('expensive', loader, { tags: [CACHE_TAGS.DASHBOARD] }),
  ]);

  assert.equal(loaderCalls, 1);
  assert.equal(r1.value, 42);
  assert.equal(r2.value, 42);
  assert.equal(r3.value, 42);
  assert.equal(r1.cacheStatus, 'MISS');
  assert.equal(r2.cacheStatus, 'COALESCED');
  assert.equal(r3.cacheStatus, 'COALESCED');

  const hit = await cache.getOrSet('expensive', loader, { tags: [CACHE_TAGS.DASHBOARD] });
  assert.equal(loaderCalls, 1);
  assert.equal(hit.cacheStatus, 'HIT');
  assert.equal(hit.value, 42);
});

test('LruCache supports tag, multi-tag, and prefix invalidation', () => {
  const cache = new LruCache<string>({ maxEntries: 20, defaultTtlMs: 60_000 });
  cache.set('products:list', 'p', { tags: [CACHE_TAGS.PRODUCTS, CACHE_TAGS.INVENTORY] });
  cache.set('products:unified', 'u', { tags: [CACHE_TAGS.PRODUCTS] });
  cache.set('customers:list', 'c', { tags: [CACHE_TAGS.CUSTOMERS] });

  const removedByTag = cache.invalidateTags([CACHE_TAGS.PRODUCTS]);
  assert.equal(removedByTag, 2);
  assert.equal(cache.get('products:list'), undefined);
  assert.equal(cache.get('products:unified'), undefined);
  assert.equal(cache.get('customers:list'), 'c');

  const removedByPrefix = cache.invalidateByPrefix('customers:');
  assert.equal(removedByPrefix, 1);
  assert.equal(cache.get('customers:list'), undefined);
});

test('LruCache ignores an old stock read after invalidation', async () => {
  const invalidators = [
    (cache: LruCache<number>) => cache.invalidateByTag(CACHE_TAGS.INVENTORY),
    (cache: LruCache<number>) => cache.invalidateByPrefix('products:'),
    (cache: LruCache<number>) => cache.clear(),
  ];
  for (const invalidate of invalidators) {
    const cache = new LruCache<number>();
    let completeOldRead!: (value: number) => void;
    const oldRead = cache.getOrSet('products:stock', () => new Promise<number>((resolve) => {
      completeOldRead = resolve;
    }), { tags: [CACHE_TAGS.INVENTORY] });

    invalidate(cache);
    const newRead = cache.getOrSet('products:stock', async () => 11);
    completeOldRead(5);

    assert.equal((await oldRead).value, 5);
    assert.equal((await newRead).value, 11);
    assert.equal(cache.get('products:stock'), 11);
  }
});
