import { NextResponse } from 'next/server';
import getPrisma, { getDatabaseTransportMode } from '@/lib/prisma';
import { appCache } from '@/lib/cache';
import {
  detectSupabaseKeyRole,
  getSupabaseConfig,
  type SupabaseResolvedConfig,
} from '@/lib/supabase/config';
import { createSupabasePrismaAdapter } from '@/lib/supabase/db-adapter';
import { checkApiRateLimit } from '@/lib/security';

export const dynamic = 'force-dynamic';

async function checkAuthHealth(cfg: SupabaseResolvedConfig) {
  if (!cfg.configured || !cfg.url) {
    return { ok: false, status: null as number | null, latencyMs: 0 };
  }
  const authStart = Date.now();
  try {
    const res = await fetch(`${cfg.url}/auth/v1/health`, {
      method: 'GET',
      headers: cfg.anonKey ? { apikey: cfg.anonKey } : {},
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    return { ok: res.ok, status: res.status, latencyMs: Date.now() - authStart };
  } catch (err) {
    return {
      ok: false,
      status: null as number | null,
      latencyMs: Date.now() - authStart,
      error: err instanceof Error ? err.message : 'Auth health check failed',
    };
  }
}

async function probeCounts(client: {
  category: { count: () => Promise<number> };
  product: { count: () => Promise<number> };
  location: { count: () => Promise<number> };
  customer: { count: () => Promise<number> };
  invoice: { count: () => Promise<number> };
}) {
  const [categories, products, locations, customers, invoices] = await Promise.all([
    client.category.count(),
    client.product.count(),
    client.location.count(),
    client.customer.count(),
    client.invoice.count(),
  ]);
  return { categories, products, locations, customers, invoices };
}

function formatDbError(message: string): string {
  if (message.includes('permission denied for schema public')) {
    return 'permission denied for schema public — run supabase/migrations/002_omar_web_rls.sql in Supabase SQL Editor.';
  }
  if (message.includes('Authentication failed')) {
    return 'PostgreSQL authentication failed — verify DATABASE_URL password (and use username postgres.<project-ref> on Supabase pooler) or remove DATABASE_URL to use Supabase HTTPS.';
  }
  return message;
}

async function checkDatabaseHealth(mode: string, cfg: SupabaseResolvedConfig) {
  const dbStart = Date.now();
  try {
    const counts = await probeCounts(getPrisma());
    return { ok: true, mode, latencyMs: Date.now() - dbStart, counts };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Database connectivity check failed';
    let httpsFallbackStatus: { ok: boolean; counts?: Record<string, number>; error?: string } | undefined;

    if (mode === 'postgres-pg' && cfg.configured) {
      try {
        const httpsCounts = await probeCounts(createSupabasePrismaAdapter());
        httpsFallbackStatus = { ok: true, counts: httpsCounts };
      } catch (httpsErr) {
        httpsFallbackStatus = {
          ok: false,
          error: httpsErr instanceof Error ? httpsErr.message : 'HTTPS probe failed',
        };
      }
    }

    return {
      ok: false,
      mode,
      latencyMs: Date.now() - dbStart,
      error: formatDbError(message),
      ...(httpsFallbackStatus ? { httpsProbe: httpsFallbackStatus } : {}),
    };
  }
}

export async function GET(request: Request) {
  const rateLimit = checkApiRateLimit(request, 'health');
  if (!rateLimit.allowed) {
    return rateLimit.response;
  }

  const startedAt = Date.now();
  const cfg = getSupabaseConfig();
  const transportMode = getDatabaseTransportMode();

  const [authHealth, database] = await Promise.all([
    checkAuthHealth(cfg),
    checkDatabaseHealth(transportMode, cfg),
  ]);

  const overallOk = database.ok && (!cfg.configured || authHealth.ok);

  return NextResponse.json(
    {
      status: overallOk ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
      latencyMs: Date.now() - startedAt,
      supabase: {
        configured: cfg.configured,
        projectHost: cfg.url ? new URL(cfg.url).host : null,
        hasServiceRoleKey: Boolean(cfg.serviceRoleKey),
        serviceRoleKeyKind: detectSupabaseKeyRole(cfg.serviceRoleKey),
        anonKeyKind: detectSupabaseKeyRole(cfg.anonKey),
        auth: authHealth,
      },
      database,
      cache: appCache.getStats(),
    },
    {
      status: overallOk ? 200 : 503,
      headers: {
        ...rateLimit.headers,
        'Cache-Control': 'no-store',
      },
    },
  );
}
