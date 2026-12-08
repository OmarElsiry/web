import { createServerClient } from '@supabase/ssr';
import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseConfig } from '@/lib/supabase/config';
import {
  type AuthCookieOptionsInput,
  isHttpsRequest,
  resolveAuthCookieOptions,
  resolveSessionCookieOptions,
  TEMPORARY_SESSION_COOKIE,
  verifySameOriginRequest,
} from '@/lib/supabase/cookie-options';
import { checkAuthRateLimit, loginPayloadSchema } from '@/lib/security';
import { ensureAuthUserProfile } from '@/lib/supabase/user-sync';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!verifySameOriginRequest(request)) {
    return NextResponse.json(
      { error: 'Cross-origin authentication requests are not allowed.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const rateLimit = checkAuthRateLimit(request);
  if (!rateLimit.allowed) {
    rateLimit.response.headers.set('Cache-Control', 'no-store');
    return rateLimit.response;
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid request body. Please provide email and password.' },
      { status: 400, headers: { 'Cache-Control': 'no-store', ...rateLimit.headers } },
    );
  }

  const parsed = loginPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message || 'Email and password are required.';
    return NextResponse.json(
      { error: message },
      { status: 400, headers: { 'Cache-Control': 'no-store', ...rateLimit.headers } },
    );
  }

  const cfg = getSupabaseConfig();
  if (!cfg.url || !(cfg.anonKey || cfg.serviceRoleKey)) {
    return NextResponse.json(
      { error: 'Authentication service is not configured yet.' },
      { status: 503, headers: { 'Cache-Control': 'no-store', ...rateLimit.headers } },
    );
  }

  const cookiesToApply: Array<{
    name: string;
    value: string;
    options?: AuthCookieOptionsInput;
  }> = [];

  const supabase = createServerClient(cfg.url, (cfg.anonKey || cfg.serviceRoleKey)!, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach((cookie) => {
          cookiesToApply.push({
            name: cookie.name,
            value: cookie.value,
            options: cookie.options as AuthCookieOptionsInput | undefined,
          });
        });
      },
    },
  });

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });

    if (error || !data.user) {
      return NextResponse.json(
        { error: error?.message || 'Invalid email or password.' },
        { status: 401, headers: { 'Cache-Control': 'no-store', ...rateLimit.headers } },
      );
    }

    await ensureAuthUserProfile(data.user).catch(() => undefined);

    const response = NextResponse.json(
      {
        success: true,
        user: {
          id: data.user.id,
          email: data.user.email ?? null,
        },
      },
      { status: 200, headers: { 'Cache-Control': 'no-store', ...rateLimit.headers } },
    );

    const isHttps = isHttpsRequest(request);
    const { rememberDevice } = parsed.data;
    cookiesToApply.forEach(({ name, value, options }) => {
      response.cookies.set(name, value, resolveSessionCookieOptions(isHttps, options, rememberDevice));
    });
    response.cookies.set(
      TEMPORARY_SESSION_COOKIE,
      rememberDevice ? '' : '1',
      resolveAuthCookieOptions(isHttps, { path: '/', maxAge: rememberDevice ? 0 : undefined }),
    );

    return response;
  } catch {
    return NextResponse.json(
      { error: 'Unable to reach the authentication service. Please try again.' },
      { status: 503, headers: { 'Cache-Control': 'no-store', ...rateLimit.headers } },
    );
  }
}
