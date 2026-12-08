import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHUNK_RECOVERY_COOLDOWN_MS,
  isStaleAssetOrActionError,
  shouldTriggerChunkRecovery,
} from '../../src/lib/chunk-recovery';

test('isStaleAssetOrActionError detects stale chunk HTML responses and Server Action mismatches', () => {
  assert.equal(isStaleAssetOrActionError("Uncaught SyntaxError: Unexpected token '<'"), true);
  assert.equal(
    isStaleAssetOrActionError('Error: An unexpected response was received from the server.'),
    true,
  );
  assert.equal(isStaleAssetOrActionError('ChunkLoadError: Loading chunk 123 failed.'), true);
  assert.equal(
    isStaleAssetOrActionError('Failed to fetch dynamically imported module https://app/_next/static/a.js'),
    true,
  );
  assert.equal(isStaleAssetOrActionError('Invalid password'), false);
  assert.equal(isStaleAssetOrActionError(''), false);
  assert.equal(isStaleAssetOrActionError(null), false);
});

test('shouldTriggerChunkRecovery enforces cooldown to prevent reload loops', () => {
  const now = 1_700_000_000_000;
  assert.equal(shouldTriggerChunkRecovery(null, now), true);
  assert.equal(shouldTriggerChunkRecovery(now - 5_000, now), false);
  assert.equal(shouldTriggerChunkRecovery(now - CHUNK_RECOVERY_COOLDOWN_MS, now), true);
  assert.equal(shouldTriggerChunkRecovery(now - CHUNK_RECOVERY_COOLDOWN_MS - 1, now), true);
});
