import test from 'node:test';
import assert from 'node:assert/strict';
import { canManageStaff, parseStaffAccess } from '../../src/lib/staff-access';
import { createSupabasePrismaAdapter } from '../../src/lib/supabase/db-adapter';

test('staff editors cannot grant access beyond their own or promote to ROOT', () => {
  const admin = { role: 'ADMIN', permissions: [] };
  const scoped = { role: 'ADMIN', permissions: ['users', 'dashboard'] };
  const cashier = { role: 'SALESPERSON', permissions: [] };
  assert.ok(canManageStaff(admin, cashier));
  assert.ok(!canManageStaff(cashier, admin));
  assert.ok(!canManageStaff(scoped, admin));
  assert.ok(!canManageStaff(admin, { role: 'ROOT', permissions: [] }));
  assert.ok(!canManageStaff({ role: 'READ_ONLY', permissions: ['users'] }, cashier));
  assert.ok(canManageStaff(scoped, { role: 'READ_ONLY', permissions: ['dashboard'] }));
});

test('invalid permission payloads never revert to broad defaults', () => {
  const form = new FormData();
  form.set('role', 'ADMIN');
  for (const value of ['[', 'null', '"users"', '[1]', '["not-a-permission"]']) {
    form.set('permissions', value);
    assert.equal(parseStaffAccess(form), null);
  }
  form.set('permissions', '["sales","sales"]');
  assert.deepEqual(parseStaffAccess(form), { role: 'ADMIN', permissions: ['sales'] });
  form.set('role', 'typo');
  assert.equal(parseStaffAccess(form), null);
});

test('REST adapters isolate write attribution for concurrent operators', async () => {
  const requests: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (_input, init) => {
    const headers = new Headers(init?.headers);
    requests.push([headers.get('x-zone-actor'), headers.get('x-zone-origin')].join('/'));
    return Response.json({ id: 'test' }, { status: 201 });
  };
  try {
    const env: NodeJS.ProcessEnv = { NODE_ENV: "test", SUPABASE_URL: 'https://example.test', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture_key' };
    await Promise.all([
      createSupabasePrismaAdapter(env, { actorId: 'one', origin: 'web' }),
      createSupabasePrismaAdapter(env, { actorId: 'two', origin: 'mobile' }),
      createSupabasePrismaAdapter(env),
    ].map(client => client.category.create({ data: { name: 'test' } })));
    assert.deepEqual(requests.sort(), ['/', 'one/web', 'two/mobile']);
  } finally {
    globalThis.fetch = original;
  }
});
