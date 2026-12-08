export interface RemoteAppVersionInfo {
  appId: string;
  versionCode: number;
  versionName: string;
  minSupportedVersionCode: number;
  apkUrl: string;
  fileSize: number;
  sha256: string | null;
  releaseNotes: {
    ar: string;
    en: string;
  };
  releasedAt: string;
}

export interface InstalledAppVersionInfo {
  versionCode: number;
  versionName: string;
}

/**
 * Compares two dot-separated semver strings (e.g. "1.2.0" vs "1.1.0").
 * Returns -1 if a < b, 0 if equal, 1 if a > b.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('.')
      .map((part) => {
        const num = Number.parseInt(part, 10);
        return Number.isFinite(num) && num >= 0 ? num : 0;
      });

  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);

  for (let i = 0; i < len; i += 1) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va < vb) return -1;
    if (va > vb) return 1;
  }
  return 0;
}

/**
 * Determines whether the server offers a newer Android APK than the installed build.
 */
export function isUpdateAvailable(
  installed: InstalledAppVersionInfo,
  latest: Pick<RemoteAppVersionInfo, 'versionCode' | 'versionName'>,
): boolean {
  if (!Number.isFinite(latest.versionCode) || latest.versionCode <= 0) {
    return false;
  }
  if (Number.isFinite(installed.versionCode) && installed.versionCode > 0) {
    if (latest.versionCode !== installed.versionCode) {
      return latest.versionCode > installed.versionCode;
    }
  }
  if (installed.versionName && latest.versionName) {
    return compareSemver(installed.versionName, latest.versionName) < 0;
  }
  return false;
}

export function isForceUpdateRequired(
  installedVersionCode: number,
  minSupportedVersionCode: number,
): boolean {
  if (!Number.isFinite(installedVersionCode) || installedVersionCode <= 0) {
    return false;
  }
  if (!Number.isFinite(minSupportedVersionCode) || minSupportedVersionCode <= 0) {
    return false;
  }
  return installedVersionCode < minSupportedVersionCode;
}

export function formatApkBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

/**
 * Resolves a relative or absolute APK URL against the active origin while
 * blocking untrusted protocols (javascript:, data:, file:, etc.).
 */
export function resolveApkDownloadUrl(apkUrl: string, origin: string): string | null {
  const trimmed = apkUrl.trim();
  if (!trimmed) return null;

  try {
    const resolved = new URL(trimmed, origin);
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

export function shouldAutoPromptUpdate(params: {
  latestVersionCode: number;
  dismissedVersionCode: number | null;
  forceUpdate: boolean;
}): boolean {
  if (params.forceUpdate) return true;
  if (params.dismissedVersionCode !== null && params.dismissedVersionCode >= params.latestVersionCode) {
    return false;
  }
  return true;
}

export interface NativeListenerHandle {
  remove?: () => Promise<void> | void;
}

/**
 * Safely subscribes to a Capacitor plugin event listener whether `addListener`
 * returns a synchronous handle (Capacitor Android native-bridge.js) or a Promise
 * (Capacitor JS proxy / tests). Returns a synchronous cleanup function.
 */
export function attachNativePluginListener<TEvent>(
  addListener:
    | ((eventName: 'updateStatus', cb: (event: TEvent) => void) => Promise<NativeListenerHandle> | NativeListenerHandle)
    | undefined,
  onEvent: (event: TEvent) => void,
): () => void {
  if (typeof addListener !== 'function') {
    return () => {};
  }

  let removed = false;
  let resolvedHandle: NativeListenerHandle | null = null;

  const safeRemove = (handle: NativeListenerHandle | null) => {
    if (!handle || typeof handle.remove !== 'function') return;
    try {
      void Promise.resolve(handle.remove()).catch(() => {});
    } catch {
      // Ignore bridge cleanup errors on unload
    }
  };

  try {
    const maybeHandle = addListener('updateStatus', (event) => {
      if (!removed && event && typeof event === 'object') {
        onEvent(event);
      }
    });

    void Promise.resolve(maybeHandle)
      .then((handle) => {
        if (removed) {
          safeRemove(handle);
        } else {
          resolvedHandle = handle ?? null;
        }
      })
      .catch(() => {});
  } catch {
    // Ignore synchronous native bridge invocation failures
  }

  return () => {
    removed = true;
    if (resolvedHandle) {
      safeRemove(resolvedHandle);
      resolvedHandle = null;
    }
  };
}

