import assert from 'node:assert/strict';
import test from 'node:test';
import { NextRequest } from 'next/server';
import { POST as login } from '../../src/app/api/auth/login/route';
import { POST as logout } from '../../src/app/api/auth/logout/route';
import { TEMPORARY_SESSION_COOKIE } from '../../src/lib/supabase/cookie-options';
import { middleware } from '../../src/middleware';

test('mobile login keeps the selected cookie lifetime through a refresh redirect and logout', async (t) => {
  const origin = 'https://mobile.example.test';
  const email = 'user@example.test';
  const user = { id: 'c28b2619-f44a-420b-baec-0ce13d456cce', email };
  const session = {
    user,
    access_token: 'test-access-token',
    refresh_token: 'test-refresh-token',
    expires_in: 3600,
    token_type: 'bearer',
  };
  const originalEnv = process.env;
  t.after(() => { process.env = originalEnv; });
  process.env = {
    ...originalEnv,
    NEXT_PUBLIC_SUPABASE_URL: 'https://project.supabase.co',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_key',
    SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test_key',
    SUPABASE_SECRET_KEY: '',
    USE_SUPABASE_REST: 'true',
  };
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : input);
    assert.equal(url.origin, 'https://project.supabase.co');
    if (url.pathname === '/auth/v1/token') {
      return Response.json({
        ...session,
        refresh_token: url.searchParams.get('grant_type') === 'refresh_token'
          ? 'rotated-refresh-token'
          : session.refresh_token,
      });
    }
    if (url.pathname === '/auth/v1/user') return Response.json(user);
    if (url.pathname === '/auth/v1/logout') return new Response(null, { status: 204 });
    if (url.pathname === '/rest/v1/User') {
      return Response.json([{ id: user.id, username: email, role: 'ADMIN' }]);
    }
    throw new Error(`Unexpected request to ${url.pathname}`);
  });

  const makeRequest = (path: string, init?: ConstructorParameters<typeof NextRequest>[1]) => {
    const headers = new Headers(init?.headers);
    headers.set('host', new URL(origin).host);
    headers.set('origin', origin);
    headers.set('content-type', 'application/json');
    return new NextRequest(`${origin}${path}`, { ...init, headers });
  };

  for (const rememberDevice of [true, false]) {
    const signIn = await login(makeRequest('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password: 'test-password', rememberDevice }),
    }));
    assert.equal(signIn.status, 200);
    const stored = signIn.cookies.get('sb-project-auth-token');
    assert.ok(stored);
    assert.equal(stored.httpOnly, true);
    assert.equal(stored.secure, true);
    assert.equal(stored.maxAge, rememberDevice ? 30 * 24 * 60 * 60 : undefined);
    assert.equal(signIn.cookies.get(TEMPORARY_SESSION_COOKIE)?.value, rememberDevice ? '' : '1');

    const expiredSession = JSON.parse(Buffer.from(stored.value.slice('base64-'.length), 'base64url').toString());
    expiredSession.expires_at = 1;
    const expiredCookie = `base64-${Buffer.from(JSON.stringify(expiredSession)).toString('base64url')}`;
    const preference = rememberDevice ? '' : `; ${TEMPORARY_SESSION_COOKIE}=1`;
    const redirect = await middleware(makeRequest('/en/m/login', {
      headers: { cookie: `${stored.name}=${expiredCookie}${preference}` },
    }));

    assert.equal(redirect.headers.get('location'), `${origin}/en/m`);
    assert.equal(redirect.headers.get('cache-control'), 'private, no-store');
    const renewed = redirect.cookies.get(stored.name);
    assert.ok(renewed);
    const renewedSession = JSON.parse(Buffer.from(renewed.value.slice('base64-'.length), 'base64url').toString());
    assert.equal(renewedSession.refresh_token, 'rotated-refresh-token');
    assert.equal(renewed.maxAge, stored.maxAge);

    const protectedPage = await middleware(makeRequest('/en/m', {
      headers: { cookie: `${stored.name}=${expiredCookie}${preference}` },
    }));
    assert.equal(protectedPage.headers.has('location'), false);
    assert.ok(protectedPage.headers.get('x-middleware-request-cookie')?.includes(renewed.value));

    const signOut = await logout(makeRequest('/api/auth/logout', {
      method: 'POST',
      headers: { cookie: `${renewed.name}=${renewed.value}${preference}` },
    }));
    assert.equal(signOut.status, 200);
    assert.equal(signOut.cookies.get(stored.name)?.maxAge, 0);
    assert.equal(signOut.cookies.get(TEMPORARY_SESSION_COOKIE)?.maxAge, 0);
  }
});
