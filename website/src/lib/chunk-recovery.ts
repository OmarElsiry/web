export const CHUNK_RECOVERY_STORAGE_KEY = 'zone_erp_chunk_recovery_ts';
export const CHUNK_RECOVERY_COOLDOWN_MS = 30_000;

export function isStaleAssetOrActionError(message: string | undefined | null): boolean {
  if (!message) return false;
  const text = String(message);
  return (
    /ChunkLoadError/i.test(text) ||
    /Loading chunk [\w-]+ failed/i.test(text) ||
    /Failed to fetch dynamically imported module/i.test(text) ||
    /Unexpected token\s*['"]?<['"]?/i.test(text) ||
    /An unexpected response was received from the server/i.test(text)
  );
}

export function shouldTriggerChunkRecovery(
  lastAttemptMs: number | null,
  nowMs: number = Date.now(),
  cooldownMs: number = CHUNK_RECOVERY_COOLDOWN_MS,
): boolean {
  if (lastAttemptMs === null || !Number.isFinite(lastAttemptMs)) return true;
  return nowMs - lastAttemptMs >= cooldownMs;
}
