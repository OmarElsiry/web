export interface AuthCookieOptionsInput {
  domain?: string;
  expires?: Date;
  httpOnly?: boolean;
  maxAge?: number;
  path?: string;
  sameSite?: boolean | 'lax' | 'strict' | 'none';
  secure?: boolean;
  partitioned?: boolean;
  priority?: 'low' | 'medium' | 'high';
}

export const TEMPORARY_SESSION_COOKIE = 'zone_mobile_temporary_session';
const REMEMBERED_SESSION_MAX_AGE = 30 * 24 * 60 * 60;

function parseForwardedProto(headers: Headers): string | null {
  const xProto = headers.get('x-forwarded-proto');
  if (xProto) {
    const first = xProto.split(',')[0]?.trim().toLowerCase();
    if (first === 'https' || first === 'http') return first;
  }
  const forwarded = headers.get('forwarded');
  if (forwarded) {
    const match = forwarded.match(/proto=(https|http)/i);
    if (match?.[1]) return match[1].toLowerCase();
  }
  return null;
}

function parseForwardedHost(headers: Headers): string | null {
  const xHost = headers.get('x-forwarded-host');
  if (xHost && xHost.trim()) {
    return xHost.split(',')[0].trim().toLowerCase();
  }
  const forwarded = headers.get('forwarded');
  if (forwarded) {
    const match = forwarded.match(/host="?([^";,\s]+)"?/i);
    if (match?.[1]) return match[1].trim().toLowerCase();
  }
  return null;
}

function extractUrlOriginHost(rawUrl: string | null): { protocol: string; host: string } | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    return {
      protocol: parsed.protocol.toLowerCase(),
      host: parsed.host.toLowerCase(),
    };
  } catch {
    return null;
  }
}

export function isLocalHost(host: string | null | undefined): boolean {
  if (!host) return false;
  const normalized = host.split(',')[0]?.trim().toLowerCase() ?? '';
  return /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|::1)(:\d+)?$/i.test(normalized);
}

function isKnownHttpsProxyHost(host: string | null | undefined): boolean {
  if (!host) return false;
  const hostname = host.split(':')[0]?.trim().toLowerCase() ?? '';
  return /\.(run\.app|googleusercontent\.com|web\.app|firebaseapp\.com)$/i.test(hostname);
}

/**
 * Determines whether the incoming request arrived over HTTPS (including behind
 * reverse proxies such as Cloud Run / nginx / AI Studio preview).
 */
export function isHttpsRequest(request: Pick<Request, 'headers'> & { url?: string }): boolean {
  const forwardedProto = parseForwardedProto(request.headers);
  if (forwardedProto === 'https') return true;

  if (request.headers.get('x-forwarded-ssl')?.trim().toLowerCase() === 'on') {
    return true;
  }

  const originInfo = extractUrlOriginHost(request.headers.get('origin'));
  if (originInfo?.protocol === 'https:') return true;

  const refererInfo = extractUrlOriginHost(request.headers.get('referer'));
  if (refererInfo?.protocol === 'https:') return true;

  // Containerized nginx behind Cloud Run terminates TLS before nginx and forwards
  // X-Forwarded-Proto: http along with X-Forwarded-Host: *.run.app.
  const forwardedHost = parseForwardedHost(request.headers);
  const directHost = request.headers.get('host')?.split(',')[0]?.trim().toLowerCase() ?? null;
  if (isKnownHttpsProxyHost(forwardedHost) || isKnownHttpsProxyHost(directHost)) {
    return true;
  }

  if (forwardedProto === 'http') return false;

  if (request.url) {
    try {
      return new URL(request.url).protocol === 'https:';
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Normalizes Supabase SSR auth cookie attributes so sessions stay HttpOnly and
 * work reliably in both HTTPS cross-site preview iframes (SameSite=None; Secure;
 * Partitioned) and local HTTP development (SameSite=Lax).
 */
export function resolveAuthCookieOptions<T extends AuthCookieOptionsInput>(
  isHttps: boolean,
  options?: T,
): T & {
  httpOnly: boolean;
  sameSite: 'none' | 'lax';
  secure: boolean;
  partitioned?: boolean;
} {
  const base = { ...(options ?? {}) } as T;
  if (isHttps) {
    return {
      ...base,
      httpOnly: true,
      sameSite: 'none',
      secure: true,
      partitioned: true,
    };
  }
  return {
    ...base,
    httpOnly: true,
    sameSite: 'lax',
    secure: false,
  };
}

export function resolveSessionCookieOptions(
  isHttps: boolean,
  options: AuthCookieOptionsInput | undefined,
  rememberDevice: boolean,
) {
  const resolved = resolveAuthCookieOptions(isHttps, options);

  // Supabase uses Max-Age=0 to delete obsolete chunks and clear the session.
  if (resolved.maxAge === 0) return resolved;

  delete resolved.expires;
  if (rememberDevice) {
    resolved.maxAge = REMEMBERED_SESSION_MAX_AGE;
  } else {
    delete resolved.maxAge;
  }
  return resolved;
}

/**
 * Verifies that cookie-mutating POST requests are not cross-site CSRF attempts
 * while gracefully supporting reverse proxies (like Cloud Run + nginx) and
 * Next.js dev server local header normalization.
 */
export function verifySameOriginRequest(request: Pick<Request, 'headers'>): boolean {
  const secFetchSite = request.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (secFetchSite === 'cross-site') {
    return false;
  }

  const originHeader = request.headers.get('origin');
  const forwardedHost = parseForwardedHost(request.headers);
  const directHost = request.headers.get('host')?.split(',')[0]?.trim().toLowerCase() ?? null;
  const refererInfo = extractUrlOriginHost(request.headers.get('referer'));

  const expectedHosts = new Set(
    [forwardedHost, directHost].filter((h): h is string => Boolean(h)),
  );

  if (originHeader) {
    const originInfo = extractUrlOriginHost(originHeader);
    if (!originInfo) return false;

    if (expectedHosts.has(originInfo.host)) {
      return true;
    }

    // If a reverse proxy or Next.js dev server normalized Host / X-Forwarded-Host to localhost,
    // allow same-origin fetch requests carrying X-Requested-With (blocked by browser CORS preflight
    // on cross-origin pages unless explicitly allowed, which we never allow).
    const nonLocalForwardedHost =
      forwardedHost && !isLocalHost(forwardedHost) ? forwardedHost : null;
    const isProxiedLocalHost =
      !nonLocalForwardedHost && (isLocalHost(directHost) || isLocalHost(forwardedHost));
    const hasXhrHeader =
      request.headers.get('x-requested-with')?.trim().toLowerCase() === 'xmlhttprequest';
    const matchesReferer = !refererInfo || refererInfo.host === originInfo.host;

    return isProxiedLocalHost && hasXhrHeader && matchesReferer && originInfo.protocol === 'https:';
  }

  return true;
}

/**
 * Resolves a safe redirect URL preserving the external public origin when behind
 * an HTTPS reverse proxy (so middleware never redirects browsers to localhost:3000).
 */
export function buildExternalRedirectUrl(
  request: Pick<Request, 'headers' | 'url'>,
  targetPath: string,
): URL {
  const forwardedHost = parseForwardedHost(request.headers);
  const originInfo = extractUrlOriginHost(request.headers.get('origin'));
  const refererInfo = extractUrlOriginHost(request.headers.get('referer'));
  const directHost = request.headers.get('host')?.split(',')[0]?.trim().toLowerCase() ?? null;

  const nonLocalForwardedHost =
    forwardedHost && !isLocalHost(forwardedHost) ? forwardedHost : null;
  const nonLocalDirectHost = directHost && !isLocalHost(directHost) ? directHost : null;

  const publicHost =
    nonLocalForwardedHost ||
    nonLocalDirectHost ||
    originInfo?.host ||
    refererInfo?.host ||
    forwardedHost ||
    directHost;

  if (publicHost) {
    const protocol = isHttpsRequest(request) ? 'https' : 'http';
    return new URL(targetPath, `${protocol}://${publicHost}`);
  }

  return new URL(targetPath, request.url);
}

export function hasExternalPublicHost(request: Pick<Request, 'headers'>): boolean {
  const forwardedHost = parseForwardedHost(request.headers);
  const directHost = request.headers.get('host')?.split(',')[0]?.trim().toLowerCase() ?? null;
  const originInfo = extractUrlOriginHost(request.headers.get('origin'));
  const refererInfo = extractUrlOriginHost(request.headers.get('referer'));

  return Boolean(
    (forwardedHost && !isLocalHost(forwardedHost)) ||
      (directHost && !isLocalHost(directHost)) ||
      (originInfo?.host && !isLocalHost(originInfo.host)) ||
      (refererInfo?.host && !isLocalHost(refererInfo.host)),
  );
}
