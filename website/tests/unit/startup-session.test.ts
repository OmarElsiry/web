import assert from 'node:assert/strict';
import test from 'node:test';
import { NextRequest } from 'next/server';
import { middleware } from '../../src/middleware';

test('website startup preserves routing and cookies when Supabase renews a session', async (t) => {
  const originalEnv = process.env;
  t.after(() => { process.env = originalEnv; });
  process.env = {
    ...originalEnv,
    NEXT_PUBLIC_SUPABASE_URL: 'https://project.supabase.co',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_key',
  };

  const user = { id: 'c28b2619-f44a-420b-baec-0ce13d456cce', email: 'user@example.test' };
  const session = {
    user,
    access_token: 'test-access-token',
    refresh_token: 'expired-session-refresh-token',
    expires_in: 3600,
    expires_at: 1,
    token_type: 'bearer',
  };
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : input);
    assert.equal(url.origin, 'https://project.supabase.co');
    if (url.pathname === '/auth/v1/user') return Response.json(user);
    assert.equal(url.pathname, '/auth/v1/token');
    assert.equal(url.searchParams.get('grant_type'), 'refresh_token');
    return Response.json({
      ...session,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      refresh_token: 'rotated-refresh-token',
    });
  });

  const cookieName = 'sb-project-auth-token';
  const expired = `base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`;
  const origin = 'https://website.example.test';
  const open = (path: string, cookie = expired) => middleware(new NextRequest(`${origin}${path}`, {
    headers: { host: 'website.example.test', cookie: `NEXT_LOCALE=en; ${cookieName}=${cookie}` },
  }));

  const startup = await open('/');
  assert.equal(startup.status, 307);
  assert.equal(startup.headers.get('location'), `${origin}/en`);
  assert.equal(startup.headers.get('cache-control'), 'private, no-store');
  const renewed = startup.cookies.get(cookieName);
  assert.ok(renewed);
  assert.ok(renewed.value.startsWith('base64-'));
  assert.notEqual(renewed.value, expired);

  const reload = await open('/', renewed.value);
  assert.equal(reload.status, 307);
  assert.equal(reload.headers.get('location'), startup.headers.get('location'));

  const dashboard = await open('/en/dashboard');
  assert.equal(dashboard.headers.has('location'), false);
  const dashboardCookie = dashboard.cookies.get(cookieName);
  assert.ok(dashboardCookie);
  assert.ok(dashboard.headers.get('x-middleware-request-cookie')?.includes(dashboardCookie.value));

  const login = await open('/en/login');
  assert.equal(login.status, 307);
  assert.equal(login.headers.get('location'), `${origin}/en/dashboard`);
  assert.ok(login.cookies.get(cookieName));
});
