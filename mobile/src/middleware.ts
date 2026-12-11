import { createServerClient } from '@supabase/ssr';
import createIntlMiddleware from 'next-intl/middleware';
import { type NextRequest, NextResponse } from 'next/server';
import { routing } from './i18n/routing';
import { getSupabaseConfig } from './lib/supabase/config';
import {
  type AuthCookieOptionsInput,
  buildExternalRedirectUrl,
  isHttpsRequest,
  resolveSessionCookieOptions,
  TEMPORARY_SESSION_COOKIE,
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

  // Next can forward an action to a worker using its dynamic route template.
  // Resolve that segment before rewriting so the request reaches the worker's page.
  const pathname = request.headers.get('x-action-forwarded') === '1'
    ? request.nextUrl.pathname.replace(/^\/(?:\[locale\]|%5Blocale%5D)(?=\/|$)/i, '')
    : request.nextUrl.pathname;
  const hasLocalePrefix = /^\/(en|ar)(\/|$)/.test(pathname);
  if (hasLocalePrefix) {
    return NextResponse.next({ request: { headers: requestHeaders } });
  }
  const rewriteUrl = request.nextUrl.clone();
  rewriteUrl.pathname = `/${locale}${pathname === '/' ? '' : pathname}`;
  return NextResponse.rewrite(rewriteUrl, { request: { headers: requestHeaders } });
}

const UNPROTECTED_PATHS = ['/m/login', '/api', '/_next', '/favicon.ico', '/manifest.webmanifest'];
const PROTECTED_ROOTS = ['/m', '/invoices', '/reports'];

function isProtectedPath(cleanPath: string): boolean {
  if (UNPROTECTED_PATHS.some((p) => cleanPath.startsWith(p))) return false;
  return cleanPath === '/' || PROTECTED_ROOTS.some((p) => cleanPath === p || cleanPath.startsWith(`${p}/`));
}

function resolveAuthRedirectPath(request: NextRequest, hasUser: boolean): string | null {
  const pathWithoutLocale = request.nextUrl.pathname.replace(/^\/(en|ar)(\/|$)/, '/');
  const isMobileLoginPage = pathWithoutLocale === '/m/login';
  const activeLocale = resolveLocaleFromRequest(request);

  if (isProtectedPath(pathWithoutLocale) && !hasUser) {
    return `/${activeLocale}/m/login`;
  }
  if ((isMobileLoginPage || pathWithoutLocale === '/') && hasUser) {
    return `/${activeLocale}/m`;
  }
  return null;
}

export async function middleware(request: NextRequest) {
  const isServerAction =
    request.method === 'POST' && request.headers.has('next-action');

  const routeRequest = () => isServerAction
    ? buildServerActionResponse(request)
    : handleI18nRouting(request);
  const cfg = getSupabaseConfig();

  // If Supabase credentials are not yet configured, return routing response safely
  if (!cfg.url || !(cfg.anonKey || cfg.serviceRoleKey)) {
    return routeRequest();
  }

  const isHttps = isHttpsRequest(request);
  const rememberDevice = !request.cookies.has(TEMPORARY_SESSION_COOKIE);
  const authCookies = new Map<string, { value: string; options: AuthCookieOptionsInput }>();

  const supabase = createServerClient(cfg.url, (cfg.anonKey || cfg.serviceRoleKey)!, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          if (options.maxAge === 0) {
            request.cookies.delete(name);
          } else {
            request.cookies.set(name, value);
          }
          authCookies.set(name, {
            value,
            options: resolveSessionCookieOptions(isHttps, options, rememberDevice),
          });
        });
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
  const redirectTarget = isServerAction ? null : resolveAuthRedirectPath(request, Boolean(user));
  const response = redirectTarget
    ? NextResponse.redirect(buildExternalRedirectUrl(request, redirectTarget))
    : routeRequest();
  authCookies.forEach(({ value, options }, name) => response.cookies.set(name, value, options));
  if (redirectTarget || user || authCookies.size > 0) {
    response.headers.set('Cache-Control', 'private, no-store');
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|manifest\\.webmanifest|icons/.*|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
