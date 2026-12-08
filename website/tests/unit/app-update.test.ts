import test from 'node:test';
import assert from 'node:assert/strict';
import {
  attachNativePluginListener,
  compareSemver,
  isUpdateAvailable,
  isForceUpdateRequired,
  formatApkBytes,
  resolveApkDownloadUrl,
  shouldAutoPromptUpdate,
} from '../../src/lib/app-update';

test('compareSemver compares major, minor, patch, and v-prefixed versions accurately', () => {
  assert.equal(compareSemver('1.1.0', '1.2.0'), -1);
  assert.equal(compareSemver('v1.2.0', '1.2.0'), 0);
  assert.equal(compareSemver('2.0.0', '1.9.9'), 1);
  assert.equal(compareSemver('1.2', '1.2.1'), -1);
});

test('isUpdateAvailable prioritizes versionCode and falls back to semver when equal', () => {
  assert.equal(
    isUpdateAvailable(
      { versionCode: 2, versionName: '1.1.0' },
      { versionCode: 3, versionName: '1.2.0' },
    ),
    true,
  );
  assert.equal(
    isUpdateAvailable(
      { versionCode: 3, versionName: '1.2.0' },
      { versionCode: 3, versionName: '1.2.0' },
    ),
    false,
  );
  assert.equal(
    isUpdateAvailable(
      { versionCode: 4, versionName: '1.3.0' },
      { versionCode: 3, versionName: '1.2.0' },
    ),
    false,
  );
  assert.equal(
    isUpdateAvailable(
      { versionCode: 3, versionName: '1.1.9' },
      { versionCode: 3, versionName: '1.2.0' },
    ),
    true,
  );
});

test('isForceUpdateRequired enforces minimum supported versionCode threshold', () => {
  assert.equal(isForceUpdateRequired(1, 2), true);
  assert.equal(isForceUpdateRequired(2, 2), false);
  assert.equal(isForceUpdateRequired(3, 2), false);
  assert.equal(isForceUpdateRequired(0, 2), false);
});

test('formatApkBytes formats B, KB, and MB cleanly', () => {
  assert.equal(formatApkBytes(0), '0 B');
  assert.equal(formatApkBytes(512), '512 B');
  assert.equal(formatApkBytes(2048), '2.0 KB');
  assert.equal(formatApkBytes(4_588_756), '4.4 MB');
});

test('resolveApkDownloadUrl resolves relative URLs safely and rejects unsafe protocols', () => {
  assert.equal(
    resolveApkDownloadUrl('/api/download-apk', 'https://stash-re.vercel.app'),
    'https://stash-re.vercel.app/api/download-apk',
  );
  assert.equal(
    resolveApkDownloadUrl('https://stash-re.vercel.app/api/download-apk', 'https://stash-re.vercel.app'),
    'https://stash-re.vercel.app/api/download-apk',
  );
  assert.equal(resolveApkDownloadUrl('javascript:alert(1)', 'https://stash-re.vercel.app'), null);
  assert.equal(resolveApkDownloadUrl('file:///etc/passwd', 'https://stash-re.vercel.app'), null);
  assert.equal(resolveApkDownloadUrl('', 'https://stash-re.vercel.app'), null);
});

test('shouldAutoPromptUpdate respects user dismissal unless forceUpdate is active', () => {
  assert.equal(
    shouldAutoPromptUpdate({ latestVersionCode: 3, dismissedVersionCode: null, forceUpdate: false }),
    true,
  );
  assert.equal(
    shouldAutoPromptUpdate({ latestVersionCode: 3, dismissedVersionCode: 2, forceUpdate: false }),
    true,
  );
  assert.equal(
    shouldAutoPromptUpdate({ latestVersionCode: 3, dismissedVersionCode: 3, forceUpdate: false }),
    false,
  );
  assert.equal(
    shouldAutoPromptUpdate({ latestVersionCode: 3, dismissedVersionCode: 3, forceUpdate: true }),
    true,
  );
});

test('attachNativePluginListener handles synchronous Capacitor native-bridge handles without throwing', async () => {
  const listenerRef: { cb?: (ev: { stage: string; progress?: number }) => void } = {};
  let removeCalled = false;
  const received: Array<{ stage: string; progress?: number }> = [];

  // Exact shape returned by Capacitor Android native-bridge.js (plain object, NOT a Promise)
  const syncAddListener = (
    _name: 'updateStatus',
    cb: (ev: { stage: string; progress?: number }) => void,
  ) => {
    listenerRef.cb = cb;
    return {
      remove: async () => {
        removeCalled = true;
      },
    };
  };

  const cleanup = attachNativePluginListener(syncAddListener, (ev) => received.push(ev));
  listenerRef.cb?.({ stage: 'downloading', progress: 42 });
  assert.equal(received.length, 1);
  assert.equal(received[0].progress, 42);

  await Promise.resolve();
  cleanup();
  assert.equal(removeCalled, true);

  // Events fired after cleanup must be ignored
  listenerRef.cb?.({ stage: 'installing', progress: 100 });
  assert.equal(received.length, 1);
});

test('attachNativePluginListener handles Promise handles and synchronous exceptions safely', async () => {
  let removeCalled = false;
  const asyncAddListener = async () => ({
    remove: () => {
      removeCalled = true;
    },
  });

  const cleanup = attachNativePluginListener(asyncAddListener, () => {});
  // Unmount before promise resolves: must still invoke remove once resolved
  cleanup();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(removeCalled, true);

  // Throwing addListener must never crash caller
  const throwingAddListener = () => {
    throw new Error('Bridge not ready');
  };
  const noopCleanup = attachNativePluginListener(throwingAddListener, () => {});
  assert.doesNotThrow(() => noopCleanup());
});
