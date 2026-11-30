'use client';

import { useEffect } from 'react';
import {
  CHUNK_RECOVERY_STORAGE_KEY,
  isStaleAssetOrActionError,
  shouldTriggerChunkRecovery,
} from '@/lib/chunk-recovery';

function attemptGuardedReload(): void {
  try {
    const raw = window.sessionStorage.getItem(CHUNK_RECOVERY_STORAGE_KEY);
    const lastAttempt = raw ? Number.parseInt(raw, 10) : null;
    const now = Date.now();
    if (!shouldTriggerChunkRecovery(lastAttempt, now)) {
      return;
    }
    window.sessionStorage.setItem(CHUNK_RECOVERY_STORAGE_KEY, String(now));
    window.location.reload();
  } catch {
    // Ignore storage access errors in restricted sandboxes
  }
}

export function ChunkRecoveryGuard() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      const msg = event.message || event.error?.message || '';
      const src = event.filename || '';
      const isNextChunkScript = src.includes('/_next/static/') || src === '';
      if (isNextChunkScript && isStaleAssetOrActionError(msg)) {
        event.preventDefault();
        attemptGuardedReload();
      }
    };

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const msg =
        typeof reason === 'string'
          ? reason
          : reason instanceof Error
            ? reason.message
            : typeof reason?.message === 'string'
              ? reason.message
              : '';
      if (isStaleAssetOrActionError(msg)) {
        event.preventDefault();
        attemptGuardedReload();
      }
    };

    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
    };
  }, []);

  return null;
}
