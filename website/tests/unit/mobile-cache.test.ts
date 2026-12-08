import test from 'node:test';
import assert from 'node:assert/strict';
import { MobileClientCache, MOBILE_CACHE_TAGS } from '../../src/lib/mobile-cache';

test('MobileClientCache serves fresh reads from memory and coalesces concurrent fetches', async () => {
  let clock = 10_000;
  const cache = new MobileClientCache(() => clock);
  let calls = 0;

  const fetcher = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 15));
    return { count: calls };
  };

  // Concurrent requests coalesce into 1 network call
  const [a, b] = await Promise.all([
    cache.getOrFetch('pos:products', fetcher, { ttlMs: 5000, tags: [MOBILE_CACHE_TAGS.PRODUCTS] }),
    cache.getOrFetch('pos:products', fetcher, { ttlMs: 5000, tags: [MOBILE_CACHE_TAGS.PRODUCTS] }),
  ]);

  assert.equal(calls, 1);
  assert.deepEqual(a, { count: 1 });
  assert.deepEqual(b, { count: 1 });
  assert.equal(cache.isFresh('pos:products'), true);
  assert.deepEqual(cache.peek('pos:products'), { count: 1 });

  // Within TTL, returns cached without calling fetcher
  clock += 2000;
  const c = await cache.getOrFetch('pos:products', fetcher, { ttlMs: 5000 });
  assert.equal(calls, 1);
  assert.deepEqual(c, { count: 1 });

  // After TTL expires, peek still returns stale data while getOrFetch refreshes
  clock += 4000;
  assert.equal(cache.isFresh('pos:products'), false);
  assert.deepEqual(cache.peek('pos:products'), { count: 1 });
  const d = await cache.getOrFetch('pos:products', fetcher, { ttlMs: 5000 });
  assert.equal(calls, 2);
  assert.deepEqual(d, { count: 2 });
});

test('MobileClientCache invalidates entries cleanly by tag', () => {
  const cache = new MobileClientCache();
  cache.set('k1', 'v1', { tags: [MOBILE_CACHE_TAGS.INVOICES, MOBILE_CACHE_TAGS.DASHBOARD] });
  cache.set('k2', 'v2', { tags: [MOBILE_CACHE_TAGS.PRODUCTS] });
  cache.set('k3', 'v3', { tags: [MOBILE_CACHE_TAGS.INVOICES] });

  const removed = cache.invalidateTags([MOBILE_CACHE_TAGS.INVOICES]);
  assert.equal(removed, 2);
  assert.equal(cache.peek('k1'), undefined);
  assert.equal(cache.peek('k3'), undefined);
  assert.equal(cache.peek('k2'), 'v2');
});

test('MobileClientCache enforces maxEntries LRU bound and sweeps expired keys first', async () => {
  let clock = 1_000;
  const cache = new MobileClientCache(() => clock, 2);

  cache.set('a', 1, { ttlMs: 1_000 });
  cache.set('b', 2, { ttlMs: 10_000 });
  assert.equal(cache.size(), 2);

  // Touch 'b' within TTL, advance clock so 'a' expires, then insert 'c' — 'a' should be swept without LRU eviction
  clock += 1_500;
  cache.set('c', 3, { ttlMs: 10_000 });
  assert.equal(cache.peek('a'), undefined);
  assert.equal(cache.peek('b'), 2);
  assert.equal(cache.peek('c'), 3);
  assert.equal(cache.getStats().evictions, 0);

  // Access 'b' via getOrFetch to bump recency so 'c' becomes LRU, then insert 'd' -> 'c' evicted
  await cache.getOrFetch('b', async () => 99, { ttlMs: 10_000 });
  cache.set('d', 4, { ttlMs: 10_000 });
  assert.equal(cache.peek('b'), 2);
  assert.equal(cache.peek('c'), undefined);
  assert.equal(cache.peek('d'), 4);
  assert.equal(cache.getStats().evictions, 1);
});

test('MobileClientCache ignores old reads after a mutation, sign-out, or forced refresh', async () => {
  const refreshes = [
    (cache: MobileClientCache) => {
      cache.invalidateTags([MOBILE_CACHE_TAGS.INVENTORY]);
      return cache.getOrFetch('products:stock', async () => 11);
    },
    (cache: MobileClientCache) => {
      cache.clear();
      return cache.getOrFetch('products:stock', async () => 11);
    },
    (cache: MobileClientCache) => cache.getOrFetch('products:stock', async () => 11, { force: true }),
  ];
  for (const refresh of refreshes) {
    const cache = new MobileClientCache();
    let completeOldRead!: (value: number) => void;
    const oldRead = cache.getOrFetch('products:stock', () => new Promise<number>((resolve) => {
      completeOldRead = resolve;
    }), { tags: [MOBILE_CACHE_TAGS.INVENTORY] });

    const newRead = refresh(cache);
    completeOldRead(5);

    assert.equal(await oldRead, 5);
    assert.equal(await newRead, 11);
    assert.equal(cache.peek('products:stock'), 11);
  }
});
