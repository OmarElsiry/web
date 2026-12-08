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

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!verifySameOriginRequest(request)) {
    return NextResponse.json(
      { error: 'Cross-origin sign-out requests are not allowed.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const cfg = getSupabaseConfig();
  const unavailable = () => NextResponse.json(
    { error: 'Unable to sign out. Please try again.' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } },
  );
  if (!cfg.url || !(cfg.anonKey || cfg.serviceRoleKey)) {
    return unavailable();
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

  let success = false;
  try {
    const { error } = await supabase.auth.signOut();
    success = !error;
  } catch {
    // Forward any cookie changes made while attempting to revoke the session.
  }

  const response = success ? NextResponse.json(
    { success },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  ) : unavailable();

  const isHttps = isHttpsRequest(request);
  const rememberDevice = !request.cookies.has(TEMPORARY_SESSION_COOKIE);
  cookiesToApply.forEach(({ name, value, options }) => {
    response.cookies.set(name, value, resolveSessionCookieOptions(isHttps, options, rememberDevice));
  });
  if (success) {
    response.cookies.set(
      TEMPORARY_SESSION_COOKIE,
      '',
      resolveAuthCookieOptions(isHttps, { path: '/', maxAge: 0 }),
    );
  }

  return response;
}
