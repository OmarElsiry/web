export const ANDROID_DEFAULT_STATUS_BAR_PX = 38;
export const MIN_NATIVE_ENV_INSET_PX = 20;

export interface SafeAreaEnvironment {
  isNativeCapacitor: boolean;
  isAndroidUserAgent: boolean;
  isAndroidWebView: boolean;
  isStandalonePwa: boolean;
  nativeInsetsApplied: boolean;
  cssSafeAreaTopPx: number;
}

/**
 * Resolves the fallback top safe-area spacer (in pixels) needed to prevent
 * Android system status-bar icons (clock, Wi-Fi, battery) from overlapping
 * top navigation controls when running inside the Capacitor APK, Android WebView,
 * or an installed standalone Android PWA.
 *
 * Returns `0` when:
 * - Native Android already applied system-bar padding to the WebView container.
 * - CSS `env(safe-area-inset-top)` already reports a real non-zero inset (>= 20px).
 * - Running in a normal desktop or mobile browser tab (which has its own chrome).
 */
export function resolveTopSafeAreaPx(env: SafeAreaEnvironment): number {
  if (env.nativeInsetsApplied) {
    return 0;
  }

  if (Number.isFinite(env.cssSafeAreaTopPx) && env.cssSafeAreaTopPx >= MIN_NATIVE_ENV_INSET_PX) {
    return 0;
  }

  if (env.isNativeCapacitor || env.isAndroidWebView) {
    return ANDROID_DEFAULT_STATUS_BAR_PX;
  }

  if (env.isStandalonePwa && env.isAndroidUserAgent) {
    return ANDROID_DEFAULT_STATUS_BAR_PX;
  }

  return 0;
}

export function isAndroidWebViewUserAgent(userAgent: string): boolean {
  if (!userAgent) return false;
  return /;\s*wv\)/i.test(userAgent) || /ZoneERP-Android/i.test(userAgent);
}

interface CapacitorWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
  };
  __ZONE_NATIVE_INSETS_APPLIED__?: boolean;
}

function measureCssEnvSafeAreaTop(): number {
  if (typeof document === 'undefined' || !document.body) return 0;
  try {
    const probe = document.createElement('div');
    probe.style.position = 'fixed';
    probe.style.top = '0';
    probe.style.left = '0';
    probe.style.width = '0';
    probe.style.height = 'env(safe-area-inset-top, 0px)';
    probe.style.visibility = 'hidden';
    probe.style.pointerEvents = 'none';
    document.body.appendChild(probe);
    const measured = probe.getBoundingClientRect().height;
    probe.remove();
    return Number.isFinite(measured) ? Math.round(measured) : 0;
  } catch {
    return 0;
  }
}

export function detectSafeAreaEnvironment(): SafeAreaEnvironment {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isNativeCapacitor: false,
      isAndroidUserAgent: false,
      isAndroidWebView: false,
      isStandalonePwa: false,
      nativeInsetsApplied: false,
      cssSafeAreaTopPx: 0,
    };
  }

  const win = window as CapacitorWindow;
  const ua = navigator.userAgent || '';

  let isNativeCapacitor = false;
  try {
    if (typeof win.Capacitor?.isNativePlatform === 'function') {
      isNativeCapacitor = Boolean(win.Capacitor.isNativePlatform());
    } else if (typeof win.Capacitor?.getPlatform === 'function') {
      const platform = win.Capacitor.getPlatform();
      isNativeCapacitor = platform === 'android' || platform === 'ios';
    }
  } catch {
    isNativeCapacitor = false;
  }

  let isStandalonePwa = false;
  try {
    isStandalonePwa = Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches);
  } catch {
    isStandalonePwa = false;
  }

  return {
    isNativeCapacitor,
    isAndroidUserAgent: /android/i.test(ua),
    isAndroidWebView: isAndroidWebViewUserAgent(ua),
    isStandalonePwa,
    nativeInsetsApplied: Boolean(win.__ZONE_NATIVE_INSETS_APPLIED__),
    cssSafeAreaTopPx: measureCssEnvSafeAreaTop(),
  };
}

export function syncTopSafeAreaInset(): number {
  if (typeof document === 'undefined') return 0;
  const env = detectSafeAreaEnvironment();
  const topPx = resolveTopSafeAreaPx(env);
  document.documentElement.style.setProperty('--safe-area-inset-top', `${topPx}px`);
  document.documentElement.dataset.androidSafeArea = topPx > 0 ? 'true' : 'false';
  return topPx;
}
