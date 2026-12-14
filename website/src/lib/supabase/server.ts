import { createServerClient } from '@supabase/ssr';
import { createClient as createSupabaseJsClient } from '@supabase/supabase-js';
import { cookies, headers } from 'next/headers';
import { ConfigurationError } from '../errors';
import { getSupabaseConfig } from './config';
import {
  type AuthCookieOptionsInput,
  isHttpsRequest,
  resolveAuthCookieOptions,
} from './cookie-options';

export async function createClient() {
  const cookieStore = await cookies();
  let isHttps = false;
  try {
    const hdrs = await headers();
    isHttps = isHttpsRequest({ headers: hdrs });
  } catch {
    isHttps = false;
  }
  const cfg = getSupabaseConfig();

  if (!cfg.url || !(cfg.anonKey || cfg.serviceRoleKey)) {
    throw new ConfigurationError(
      'Supabase URL and public key are not configured in environment secrets.',
    );
  }

  return createServerClient(cfg.url, (cfg.anonKey || cfg.serviceRoleKey)!, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(
              name,
              value,
              resolveAuthCookieOptions(isHttps, options as AuthCookieOptionsInput | undefined),
            ),
          );
        } catch {
          // Safe to ignore when invoked inside a Server Component; middleware refreshes cookies.
        }
      },
    },
  });
}

export async function createAdminClient() {
  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.serviceRoleKey) {
    throw new ConfigurationError(
      'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for admin operations.',
    );
  }

  return createSupabaseJsClient(cfg.url, cfg.serviceRoleKey, {
    global: { headers: { 'X-Zone-Origin': 'web' } },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
