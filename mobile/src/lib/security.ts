import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { AuthenticationError, jsonErrorResponse, RateLimitError } from './errors';
import { createClient } from './supabase/server';

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
}

export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly now: () => number;

  constructor(options: { windowMs: number; maxRequests: number; now?: () => number }) {
    this.windowMs = Math.max(1000, options.windowMs);
    this.maxRequests = Math.max(1, options.maxRequests);
    this.now = options.now ?? (() => Date.now());
  }

  public consume(clientKey: string): RateLimitResult {
    const current = this.now();
    const windowStart = current - this.windowMs;
    const timestamps = (this.hits.get(clientKey) ?? []).filter((ts) => ts > windowStart);

    if (timestamps.length >= this.maxRequests) {
      const resetAtMs = (timestamps[0] ?? current) + this.windowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - current) / 1000));
      this.hits.set(clientKey, timestamps);
      return {
        allowed: false,
        limit: this.maxRequests,
        remaining: 0,
        resetAtMs,
        retryAfterSeconds,
      };
    }

    timestamps.push(current);
    this.hits.set(clientKey, timestamps);
    const resetAtMs = (timestamps[0] ?? current) + this.windowMs;
    return {
      allowed: true,
      limit: this.maxRequests,
      remaining: Math.max(0, this.maxRequests - timestamps.length),
      resetAtMs,
      retryAfterSeconds: 0,
    };
  }

  public reset(clientKey?: string): void {
    if (clientKey) {
      this.hits.delete(clientKey);
    } else {
      this.hits.clear();
    }
  }
}

const globalForLimiter = globalThis as typeof globalThis & {
  __omarWebLimiter?: SlidingWindowRateLimiter;
  __omarWebAuthLimiter?: SlidingWindowRateLimiter;
};

export const apiRateLimiter =
  globalForLimiter.__omarWebLimiter ??
  new SlidingWindowRateLimiter({
    windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 60_000,
    maxRequests: Number(process.env.RATE_LIMIT_MAX_REQUESTS) || 120,
  });

export const authRateLimiter =
  globalForLimiter.__omarWebAuthLimiter ??
  new SlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: 25,
  });

if (process.env.NODE_ENV !== 'production') {
  globalForLimiter.__omarWebLimiter = apiRateLimiter;
  globalForLimiter.__omarWebAuthLimiter = authRateLimiter;
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return request.headers.get('x-real-ip') || 'local-client';
}

export function checkApiRateLimit(
  request: Request,
  bucket = 'api',
  limiter: SlidingWindowRateLimiter = apiRateLimiter,
): { allowed: true; headers: Record<string, string> } | { allowed: false; response: NextResponse } {
  const result = limiter.consume(`${bucket}:${getClientIp(request)}`);
  const headers: Record<string, string> = {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(Math.ceil(result.resetAtMs / 1000)),
  };

  if (!result.allowed) {
    const response = jsonErrorResponse(new RateLimitError(result.retryAfterSeconds));
    Object.entries(headers).forEach(([k, v]) => response.headers.set(k, v));
    return { allowed: false, response };
  }

  return { allowed: true, headers };
}

export function checkAuthRateLimit(request: Request) {
  return checkApiRateLimit(request, 'auth-login', authRateLimiter);
}

export const loginPayloadSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(254),
  password: z.string().min(1, 'Password is required.').max(256),
  rememberDevice: z.boolean().default(true),
});

/**
 * Verifies the caller has an active Supabase Auth session on protected API routes.
 */
export async function requireApiAuth(): Promise<
  { ok: true; userId: string; email?: string } | { ok: false; response: NextResponse }
> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) {
      return { ok: false, response: jsonErrorResponse(new AuthenticationError()) };
    }
    return { ok: true, userId: user.id, email: user.email };
  } catch {
    return { ok: false, response: jsonErrorResponse(new AuthenticationError()) };
  }
}

/**
 * Constant-time CRON_SECRET verification using Authorization: Bearer or x-cron-secret headers.
 */
export function verifyCronAuthorization(
  request: Request,
  expectedSecret = process.env.CRON_SECRET,
): boolean {
  if (!expectedSecret || expectedSecret.trim().length < 8) {
    return false;
  }
  const authHeader = request.headers.get('authorization');
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const headerSecret = request.headers.get('x-cron-secret')?.trim() || bearer;

  if (!headerSecret) {
    return false;
  }

  const a = Buffer.from(headerSecret, 'utf8');
  const b = Buffer.from(expectedSecret.trim(), 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

/**
 * Neutralizes CSV formula injection (=, +, -, @, tab, CR) before writing CSV exports.
 */
export function sanitizeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export const bulkCustomerItemSchema = z.object({
  name: z.string().trim().min(1, 'Customer name is required').max(160),
  phone: z.string().trim().max(40).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  governorate: z.string().trim().max(80).optional().nullable(),
  balance: z
    .union([z.number(), z.string()])
    .optional()
    .transform((v) => {
      if (v === undefined || v === '') return 0;
      const n = Number(v);
      return Number.isFinite(n) ? n : 0;
    }),
});

export const bulkCustomerImportSchema = z
  .array(bulkCustomerItemSchema)
  .min(1, 'At least one customer record is required.')
  .max(1000, 'Bulk import is capped at 1,000 customers per request.');

export const productInputSchema = z.object({
  name: z.string().trim().min(1, 'Product name is required').max(200),
  sku: z.string().trim().min(1, 'SKU is required').max(80),
  categoryId: z.string().trim().min(1, 'Category is required'),
  costPrice: z.number().finite().min(0, 'Cost price cannot be negative'),
  baseSellingPrice: z.number().finite().min(0, 'Selling price cannot be negative'),
  retailPrice: z.number().finite().min(0).optional(),
  lowestRetailPrice: z.number().finite().min(0).optional(),
  wholesalePrice: z.number().finite().min(0).optional(),
  lowestWholesalePrice: z.number().finite().min(0).optional(),
  unit: z.string().trim().min(1).max(32).optional(),
  image: z.string().trim().max(500).optional(),
  lowStockThreshold: z.number().int().min(0).max(2147483647).optional(),
  initialQuantity: z.number().int().min(0).optional(),
});
