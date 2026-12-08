import { createServerClient } from '@supabase/ssr';
import createIntlMiddleware from 'next-intl/middleware';
import { type NextRequest, NextResponse } from 'next/server';
import { routing } from './i18n/routing';
import { getSupabaseConfig } from './lib/supabase/config';
import {
  type AuthCookieOptionsInput,
  buildExternalRedirectUrl,
  isHttpsRequest,
  resolveAuthCookieOptions,
} from './lib/supabase/cookie-options';

const handleI18nRouting = createIntlMiddleware(routing);

function resolveLocaleFromRequest(request: NextRequest): 'en' | 'ar' {
  const pathMatch = request.nextUrl.pathname.match(/^\/(en|ar)(\/|$)/);
  if (pathMatch && (pathMatch[1] === 'en' || pathMatch[1] === 'ar')) {
    return pathMatch[1];
  }
  const cookieLocale = request.cookies.get('NEXT_LOCALE')?.value;
  if (cookieLocale === 'en' || cookieLocale === 'ar') {
    return cookieLocale;
  }
  return routing.defaultLocale;
}

function buildServerActionResponse(request: NextRequest): NextResponse {
  const locale = resolveLocaleFromRequest(request);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('X-NEXT-INTL-LOCALE', locale);

  const pathname = request.nextUrl.pathname;
  const hasLocalePrefix = /^\/(en|ar)(\/|$)/.test(pathname);
  if (hasLocalePrefix) {
    return NextResponse.next({ request: { headers: requestHeaders } });
  }
  const rewriteUrl = request.nextUrl.clone();
  rewriteUrl.pathname = `/${locale}${pathname === '/' ? '' : pathname}`;
  return NextResponse.rewrite(rewriteUrl, { request: { headers: requestHeaders } });
}

const UNPROTECTED_PATHS = ['/login', '/api', '/_next', '/favicon.ico'];
const PROTECTED_ROOTS = [
  '/dashboard',
  '/products',
  '/inventory',
  '/sales',
  '/invoices',
  '/customers',
  '/profits',
  '/staff-sales',
  '/logs',
  '/users',
  '/expenses',
  '/refunds',
  '/suppliers',
  '/incoming',
  '/movements',
  '/pricing',
  '/stocktake',
  '/analytics',
  '/reports',
  '/guide',
];

function isProtectedPath(cleanPath: string): boolean {
  if (UNPROTECTED_PATHS.some((p) => cleanPath.startsWith(p))) return false;
  return cleanPath === '/' || PROTECTED_ROOTS.some((p) => cleanPath === p || cleanPath.startsWith(`${p}/`));
}

function resolveAuthRedirectPath(request: NextRequest, hasUser: boolean): string | null {
  const pathWithoutLocale = request.nextUrl.pathname.replace(/^\/(en|ar)(\/|$)/, '/');
  const isLoginPage = pathWithoutLocale === '/login';
  const activeLocale = resolveLocaleFromRequest(request);

  if (isProtectedPath(pathWithoutLocale) && !hasUser) {
    return `/${activeLocale}/login`;
  }
  if (isLoginPage && hasUser) {
    return `/${activeLocale}/dashboard`;
  }
  return null;
}

export async function middleware(request: NextRequest) {
  const isServerAction =
    request.method === 'POST' && request.headers.has('next-action');

  const baseResponse = isServerAction
    ? buildServerActionResponse(request)
    : handleI18nRouting(request);
  const cfg = getSupabaseConfig();

  // If Supabase credentials are not yet configured, return routing response safely
  if (!cfg.url || !(cfg.anonKey || cfg.serviceRoleKey)) {
    return baseResponse;
  }

  let supabaseResponse = baseResponse;
  const isHttps = isHttpsRequest(request);

  const supabase = createServerClient(cfg.url, (cfg.anonKey || cfg.serviceRoleKey)!, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = isServerAction
          ? buildServerActionResponse(request)
          : NextResponse.next({ request });
        baseResponse.headers.forEach((v, k) => supabaseResponse.headers.set(k, v));
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(
            name,
            value,
            resolveAuthCookieOptions(isHttps, options as AuthCookieOptionsInput | undefined),
          ),
        );
      },
    },
  });

  let user = null;
  try {
    const { data } = await supabase.auth.getUser();
    user = data.user;
  } catch {
    user = null;
  }

  // Never send a raw HTTP 307 redirect to a Next.js Server Action POST;
  // Server Actions use Next.js RSC action protocol and handle auth internally.
  if (isServerAction) {
    return supabaseResponse;
  }

  const redirectTarget = resolveAuthRedirectPath(request, Boolean(user));
  if (redirectTarget) {
    const res = NextResponse.redirect(buildExternalRedirectUrl(request, redirectTarget));
    res.headers.set('Cache-Control', 'no-store');
    return res;
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    '/((?!api|_next|__nextjs|favicon\\.ico|manifest\\.webmanifest|icons/.*|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|apk|js|mjs|css|map|json|woff2?|ttf)$).*)',
  ],
};
