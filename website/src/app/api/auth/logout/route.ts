import { createServerClient } from '@supabase/ssr';
import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseConfig } from '@/lib/supabase/config';
import {
  type AuthCookieOptionsInput,
  isHttpsRequest,
  resolveAuthCookieOptions,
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
  if (!cfg.url || !(cfg.anonKey || cfg.serviceRoleKey)) {
    return NextResponse.json(
      { success: true },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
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
    await supabase.auth.signOut();
  } catch {
    // Still clear client auth cookies even if upstream session was already revoked.
  }

  const response = NextResponse.json(
    { success: true },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );

  const isHttps = isHttpsRequest(request);
  cookiesToApply.forEach(({ name, value, options }) => {
    response.cookies.set(name, value, resolveAuthCookieOptions(isHttps, options));
  });

  return response;
}
