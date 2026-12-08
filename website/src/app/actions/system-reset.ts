'use server';

import { revalidatePath } from 'next/cache';
import getPrisma, { getDatabaseTransportMode } from '@/lib/prisma';
import { createAdminClient } from '@/lib/supabase/server';
import { appCache, CACHE_TAGS } from '@/lib/cache';
import { SlidingWindowRateLimiter } from '@/lib/security';
import { getCurrentUser } from './permissions';
import {
  canUserRunSystemReset,
  isValidResetConfirmation,
  verifyResetPasscode,
  type SystemResetSummary,
} from '@/lib/system-reset';

const globalForResetLimiter = globalThis as typeof globalThis & {
  __omarSystemResetLimiter?: SlidingWindowRateLimiter;
};

const resetPasscodeLimiter =
  globalForResetLimiter.__omarSystemResetLimiter ??
  new SlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: 5,
  });

if (process.env.NODE_ENV !== 'production') {
  globalForResetLimiter.__omarSystemResetLimiter = resetPasscodeLimiter;
}

export type SystemResetErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'RATE_LIMITED'
  | 'NOT_CONFIGURED'
  | 'INVALID_PASSCODE'
  | 'INVALID_CONFIRMATION'
  | 'RESET_FAILED';

export type VerifyPasscodeActionResult =
  | { ok: true; preservedUsersCount: number }
  | {
      ok: false;
      errorCode: SystemResetErrorCode;
      retryAfterSeconds?: number;
      remainingAttempts?: number;
    };

export type ExecuteResetActionResult =
  | { ok: true; summary: SystemResetSummary }
  | {
      ok: false;
      errorCode: SystemResetErrorCode;
      retryAfterSeconds?: number;
      remainingAttempts?: number;
    };

export async function getCanAccessSystemResetAction(): Promise<{ allowed: boolean }> {
  try {
    const user = await getCurrentUser();
    return { allowed: Boolean(user && canUserRunSystemReset(user.role)) };
  } catch {
    return { allowed: false };
  }
}

export async function verifySystemResetPasscodeAction(
  passcode: string,
): Promise<VerifyPasscodeActionResult> {
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, errorCode: 'UNAUTHORIZED' };
  }
  if (!canUserRunSystemReset(user.role)) {
    return { ok: false, errorCode: 'FORBIDDEN' };
  }

  if (!process.env.SYSTEM_RESET_PASSCODE?.trim()) {
    return { ok: false, errorCode: 'NOT_CONFIGURED' };
  }

  const rate = resetPasscodeLimiter.consume(`verify:${user.id}`);
  if (!rate.allowed) {
    return {
      ok: false,
      errorCode: 'RATE_LIMITED',
      retryAfterSeconds: rate.retryAfterSeconds,
    };
  }

  if (!verifyResetPasscode(passcode)) {
    return {
      ok: false,
      errorCode: 'INVALID_PASSCODE',
      remainingAttempts: rate.remaining,
    };
  }

  const prisma = getPrisma();
  const preservedUsersCount = await prisma.user.count();
  return { ok: true, preservedUsersCount };
}

export async function executeSystemDataResetAction(payload: {
  passcode: string;
  confirmationText: string;
}): Promise<ExecuteResetActionResult> {
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, errorCode: 'UNAUTHORIZED' };
  }
  if (!canUserRunSystemReset(user.role)) {
    return { ok: false, errorCode: 'FORBIDDEN' };
  }

  if (!process.env.SYSTEM_RESET_PASSCODE?.trim()) {
    return { ok: false, errorCode: 'NOT_CONFIGURED' };
  }

  const rate = resetPasscodeLimiter.consume(`execute:${user.id}`);
  if (!rate.allowed) {
    return {
      ok: false,
      errorCode: 'RATE_LIMITED',
      retryAfterSeconds: rate.retryAfterSeconds,
    };
  }

  if (!verifyResetPasscode(payload.passcode)) {
    return {
      ok: false,
      errorCode: 'INVALID_PASSCODE',
      remainingAttempts: rate.remaining,
    };
  }

  if (!isValidResetConfirmation(payload.confirmationText)) {
    return { ok: false, errorCode: 'INVALID_CONFIRMATION' };
  }

  try {
    let summary: SystemResetSummary;
    if (getDatabaseTransportMode() === 'supabase-https') {
      const client = await createAdminClient();
      const { data, error } = await client.rpc('reset_business_data', { p_actor_id: user.id });
      if (error || !data) return { ok: false, errorCode: 'RESET_FAILED' };
      summary = data as SystemResetSummary;
    } else {
      const [row] = await getPrisma().$queryRaw<{ summary: SystemResetSummary }[]>`
        SELECT public.reset_business_data(${user.id}::text) AS summary
      `;
      summary = row.summary;
    }

    appCache.invalidateTags(Object.values(CACHE_TAGS));
    appCache.clear();
    revalidatePath('/', 'layout');

    return { ok: true, summary };
  } catch {
    return { ok: false, errorCode: 'RESET_FAILED' };
  }
}
