export interface SupabaseResolvedConfig {
  url: string | null;
  anonKey: string | null;
  serviceRoleKey: string | null;
  projectHost: string | null;
  configured: boolean;
  hasAdminKey: boolean;
  timeoutMs: number;
}

/**
 * Validates and normalizes a Supabase URL to its clean origin (e.g. strips `/rest/v1/`
 * if copied from the Supabase REST API box and rejects unsafe schemes).
 */
export function parseSafeSupabaseUrl(rawUrl?: string): URL | null {
  if (!rawUrl || !rawUrl.trim()) {
    return null;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && isLocal)) {
      return new URL(parsed.origin);
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Resolves Supabase configuration from standard Next.js or server environment variables
 * without ever exposing secret values to clients.
 */
export type SupabaseKeyRole =
  | 'service_role'
  | 'anon'
  | 'sb_secret'
  | 'sb_publishable'
  | 'unknown'
  | 'missing';

/**
 * Inspects non-secret metadata (key prefix or JWT role claim) so diagnostics can
 * verify whether a configured key is a service_role/secret key without exposing it.
 */
export function detectSupabaseKeyRole(key?: string | null): SupabaseKeyRole {
  if (!key || !key.trim()) return 'missing';
  const trimmed = key.trim();
  if (trimmed.startsWith('sb_secret_')) return 'sb_secret';
  if (trimmed.startsWith('sb_publishable_')) return 'sb_publishable';

  const parts = trimmed.split('.');
  if (parts.length === 3) {
    try {
      const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
      const payload = JSON.parse(payloadJson) as { role?: unknown };
      if (payload.role === 'service_role') return 'service_role';
      if (payload.role === 'anon') return 'anon';
    } catch {
      return 'unknown';
    }
  }
  return 'unknown';
}

export function getSupabaseConfig(env: NodeJS.ProcessEnv = process.env): SupabaseResolvedConfig {
  const parsedUrl = parseSafeSupabaseUrl(env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL);
  const rawAnon = (
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    env.SUPABASE_PUBLISHABLE_KEY ||
    env.SUPABASE_ANON_KEY ||
    ''
  ).trim();
  const rawService = (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || '').trim();

  const anonKey = rawAnon.length > 10 ? rawAnon : null;
  const serviceRoleKey = rawService.length > 10 ? rawService : null;
  const parsedTimeout = Number(env.SUPABASE_TIMEOUT_MS);
  const timeoutMs =
    Number.isFinite(parsedTimeout) && parsedTimeout >= 1000
      ? Math.min(30_000, parsedTimeout)
      : 8_000;

  return {
    url: parsedUrl ? parsedUrl.origin : null,
    anonKey,
    serviceRoleKey,
    projectHost: parsedUrl ? parsedUrl.host : null,
    configured: Boolean(parsedUrl && (anonKey || serviceRoleKey)),
    hasAdminKey: Boolean(parsedUrl && serviceRoleKey),
    timeoutMs,
  };
}
