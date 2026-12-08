import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from '../generated/client';
import { getSupabaseConfig } from './supabase/config';
import { createSupabasePrismaAdapter } from './supabase/db-adapter';

const globalForPrisma = globalThis as typeof globalThis & {
  __omarPrismaClient?: PrismaClient;
  __omarDbMode?: 'postgres-pg' | 'supabase-https';
};

/**
 * Checks whether DATABASE_URL looks like a real PostgreSQL connection string
 * rather than an unedited template placeholder.
 */
export function isUsableDatabaseUrl(rawUrl?: string): boolean {
  if (!rawUrl || !rawUrl.trim()) return false;
  const trimmed = rawUrl.trim();
  const lower = trimmed.toLowerCase();
  if (
    lower.includes('placeholder') ||
    lower.includes('[your-password]') ||
    lower.includes('[your-database-password]') ||
    lower.includes('your-project-ref') ||
    lower.includes('postgres:password@')
  ) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === 'postgresql:' || parsed.protocol === 'postgres:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function getDatabaseTransportMode(): 'postgres-pg' | 'supabase-https' {
  if (globalForPrisma.__omarDbMode) {
    return globalForPrisma.__omarDbMode;
  }
  const hasDirectPg =
    isUsableDatabaseUrl(process.env.DATABASE_URL) && process.env.USE_SUPABASE_REST !== 'true';
  return hasDirectPg ? 'postgres-pg' : 'supabase-https';
}

export function resetPrismaTransportCache(): void {
  globalForPrisma.__omarPrismaClient = undefined;
  globalForPrisma.__omarDbMode = undefined;
}

const getPrisma = (): PrismaClient => {
  if (globalForPrisma.__omarPrismaClient) {
    return globalForPrisma.__omarPrismaClient;
  }

  const mode = getDatabaseTransportMode();

  if (mode === 'postgres-pg') {
    const connectionString = process.env.DATABASE_URL!;
    const isSupabasePg =
      connectionString.includes('.supabase.co') || connectionString.includes('.pooler.supabase.com');
    const pool = new Pool({
      connectionString,
      ...(isSupabasePg && !connectionString.includes('sslmode=disable')
        ? { ssl: { rejectUnauthorized: false } }
        : {}),
      max: Number(process.env.PG_POOL_MAX) || 20,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 8_000,
      statement_timeout: 15_000,
    });
    const adapter = new PrismaPg(pool);
    const client = new PrismaClient({
      adapter,
      log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
    });
    globalForPrisma.__omarPrismaClient = client;
    globalForPrisma.__omarDbMode = 'postgres-pg';
    return client;
  }

  const cfg = getSupabaseConfig();
  if (cfg.configured) {
    const adapterClient = createSupabasePrismaAdapter() as PrismaClient;
    globalForPrisma.__omarPrismaClient = adapterClient;
    globalForPrisma.__omarDbMode = 'supabase-https';
    return adapterClient;
  }

  throw new Error(
    'No database transport configured. Set SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (HTTPS) or DATABASE_URL (PostgreSQL).',
  );
};

export default getPrisma;
