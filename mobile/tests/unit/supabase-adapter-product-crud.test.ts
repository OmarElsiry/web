import test from 'node:test';
import assert from 'node:assert/strict';
import { createSupabasePrismaAdapter } from '../../src/lib/supabase/db-adapter';

type Row = Record<string, unknown>;

interface MockDbState {
  Category: Row[];
  Product: Row[];
  Location: Row[];
  Inventory: Row[];
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function buildRowMatcher(searchParams: URLSearchParams): (r: Row) => boolean {
  const filters: Array<(r: Row) => boolean> = [];
  for (const [k, v] of searchParams.entries()) {
    if (k === 'select' || k === 'order' || k === 'limit' || k === 'offset') continue;
    if (v.startsWith('eq.')) {
      const val = v.slice(3);
      filters.push((r) => String(r[k]) === val);
    } else if (v.startsWith('in.(') && v.endsWith(')')) {
      const vals = v
        .slice(4, -1)
        .split(',')
        .map((s) => s.replace(/^"|"$/g, ''));
      filters.push((r) => vals.includes(String(r[k])));
    }
  }
  return (r: Row) => filters.every((fn) => fn(r));
}

function handleGet(rows: Row[], match: (r: Row) => boolean, isSingle: boolean): Response {
  const found = rows.filter(match);
  if (!isSingle) return jsonResponse(found);
  if (found.length === 0) {
    return jsonResponse({ code: 'PGRST116', message: 'No rows found' }, 406);
  }
  return jsonResponse(found[0]);
}

function handlePost(
  table: keyof MockDbState,
  rows: Row[],
  bodyText: string | undefined,
  isSingle: boolean,
): Response {
  const parsed: unknown = bodyText ? JSON.parse(bodyText) : {};
  const items = (Array.isArray(parsed) ? parsed : [parsed]) as Row[];
  for (const item of items) {
    if (table === 'Product' && rows.some((r) => r.sku === item.sku)) {
      return jsonResponse(
        { code: '23505', message: 'duplicate key value violates unique constraint' },
        409,
      );
    }
    rows.push({ ...item });
  }
  return jsonResponse(isSingle ? items[0] : items, 201);
}

function handlePatch(
  rows: Row[],
  match: (r: Row) => boolean,
  bodyText: string | undefined,
  isSingle: boolean,
): Response {
  const patch = (bodyText ? JSON.parse(bodyText) : {}) as Row;
  const updated: Row[] = [];
  for (const row of rows) {
    if (match(row)) {
      Object.assign(row, patch);
      updated.push({ ...row });
    }
  }
  return jsonResponse(isSingle ? updated[0] : updated);
}

function handleDelete(
  state: MockDbState,
  table: keyof MockDbState,
  match: (r: Row) => boolean,
  isSingle: boolean,
): Response {
  const kept: Row[] = [];
  const removed: Row[] = [];
  for (const row of state[table] ?? []) {
    if (match(row)) removed.push(row);
    else kept.push(row);
  }
  state[table] = kept;
  return jsonResponse(isSingle ? removed[0] : removed);
}

function createMockFetch(state: MockDbState): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input.toString());
    const method = (init?.method ?? 'GET').toUpperCase();
    const table = url.pathname.split('/rest/v1/')[1]?.split('/')[0] as keyof MockDbState;
    const rows = state[table] ?? [];
    const match = buildRowMatcher(url.searchParams);
    const accept = new Headers(init?.headers).get('accept') ?? '';
    const isSingle = accept.includes('vnd.pgrst.object+json');
    const bodyText = init?.body ? String(init.body) : undefined;

    if (method === 'GET') return handleGet(rows, match, isSingle);
    if (method === 'POST') return handlePost(table, rows, bodyText, isSingle);
    if (method === 'PATCH') return handlePatch(rows, match, bodyText, isSingle);
    if (method === 'DELETE') return handleDelete(state, table, match, isSingle);
    return jsonResponse([]);
  }) as typeof fetch;
}

test('createSupabasePrismaAdapter handles full Product CRUD, relations, duplicate SKU P2002, and Inventory upsert', async () => {
  const state: MockDbState = {
    Category: [{ id: 'cat-coffee', name: 'Coffee Beans' }],
    Product: [],
    Location: [{ id: 'loc-main', name: 'Main Warehouse', type: 'WAREHOUSE' }],
    Inventory: [],
  };

  const originalFetch = globalThis.fetch;
  globalThis.fetch = createMockFetch(state);

  try {
    const adapter = createSupabasePrismaAdapter({
      SUPABASE_URL: 'https://example.supabase.co/rest/v1/',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key-1234567890',
    } as unknown as NodeJS.ProcessEnv);

    const created = await adapter.product.create({
      data: {
        name: 'Brazilian Santos 1kg',
        sku: 'COF-BRZ-1000',
        categoryId: 'cat-coffee',
        costPrice: 320,
        baseSellingPrice: 450,
        unit: 'kg',
      },
    });
    assert.ok(created.id);
    assert.equal(created.sku, 'COF-BRZ-1000');

    await assert.rejects(
      () =>
        adapter.product.create({
          data: {
            name: 'Duplicate Coffee',
            sku: 'COF-BRZ-1000',
            categoryId: 'cat-coffee',
            costPrice: 300,
            baseSellingPrice: 400,
          },
        }),
      (err: unknown) => typeof err === 'object' && err !== null && (err as { code?: string }).code === 'P2002',
    );

    const inv = await adapter.inventory.upsert({
      where: {
        productId_locationId: {
          productId: created.id,
          locationId: 'loc-main',
        },
      },
      update: { quantity: { increment: 15 } },
      create: {
        productId: created.id,
        locationId: 'loc-main',
        quantity: 20,
      },
    });
    assert.equal(inv.quantity, 20);

    const listed = await adapter.product.findMany({
      include: {
        category: true,
        inventoryItems: { include: { location: true } },
      },
    });
    assert.equal(listed.length, 1);
    assert.equal(listed[0].category.name, 'Coffee Beans');
    assert.equal(listed[0].inventoryItems[0].quantity, 20);
    assert.equal(listed[0].inventoryItems[0].location.name, 'Main Warehouse');

    // Regression: nested select omitting `id` must still match foreignKey -> target
    const listedWithSelect = await adapter.product.findMany({
      include: {
        category: { select: { name: true } },
        inventoryItems: {
          include: {
            location: { select: { name: true } },
          },
        },
      },
    });
    assert.equal(listedWithSelect[0].category?.name, 'Coffee Beans');
    assert.equal(listedWithSelect[0].inventoryItems[0].location?.name, 'Main Warehouse');

    const updated = await adapter.product.update({
      where: { id: created.id },
      data: { baseSellingPrice: 480 },
    });
    assert.equal(updated.baseSellingPrice, 480);

    await adapter.inventory.deleteMany({ where: { productId: created.id } });
    await adapter.product.delete({ where: { id: created.id } });
    const count = await adapter.product.count();
    assert.equal(count, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
