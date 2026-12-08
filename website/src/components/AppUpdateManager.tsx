'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useLocale } from 'next-intl';
import {
  Download,
  RefreshCw,
  ShieldCheck,
  X,
  AlertCircle,
  CheckCircle2,
  Settings,
  Sparkles,
} from 'lucide-react';
import clsx from 'clsx';
import { useMobileTheme } from '@/components/ThemeProvider';
import {
  attachNativePluginListener,
  formatApkBytes,
  isForceUpdateRequired,
  isUpdateAvailable,
  resolveApkDownloadUrl,
  shouldAutoPromptUpdate,
  type NativeListenerHandle,
  type RemoteAppVersionInfo,
} from '@/lib/app-update';

interface ZoneUpdaterAppInfo {
  appId: string;
  versionCode: number;
  versionName: string;
  canInstallPackages: boolean;
}

interface ZoneUpdaterStatusEvent {
  stage: 'downloading' | 'verifying' | 'needs_permission' | 'installing' | 'error';
  progress?: number;
  downloadedBytes?: number;
  totalBytes?: number;
  message?: string;
}

interface ZoneUpdaterPluginHandle {
  getAppInfo?: () => Promise<ZoneUpdaterAppInfo> | ZoneUpdaterAppInfo;
  canInstallPackages?: () => Promise<{ allowed: boolean }> | { allowed: boolean };
  openInstallPermissionSettings?: () => Promise<void> | void;
  setTopBarColor?: (options: { color: string; darkIcons: boolean }) => Promise<void> | void;
  downloadAndInstall?: (options: {
    url: string;
    sha256?: string;
  }) => Promise<{ started: boolean; needsPermission: boolean }> | { started: boolean; needsPermission: boolean };
  addListener?: (
    eventName: 'updateStatus',
    listenerFunc: (event: ZoneUpdaterStatusEvent) => void,
  ) => Promise<NativeListenerHandle> | NativeListenerHandle;
}

interface CapacitorWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: {
      ZoneUpdater?: ZoneUpdaterPluginHandle;
    };
  };
}

type UpdateUiPhase =
  | 'idle'
  | 'prompt'
  | 'downloading'
  | 'verifying'
  | 'needs_permission'
  | 'installing'
  | 'error'
  | 'up_to_date';

const DISMISSED_VERSION_STORAGE_KEY = 'zone-erp-dismissed-update-code';
const MANUAL_CHECK_EVENT = 'zone:check-app-update';
const subscribeNoop = () => () => {};

function getIsNativeAndroid(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const cap = (window as CapacitorWindow).Capacitor;
    return Boolean(cap?.isNativePlatform?.());
  } catch {
    return false;
  }
}

function getServerIsNativeAndroid(): boolean {
  return false;
}

function getZoneUpdaterPlugin(): ZoneUpdaterPluginHandle | null {
  if (typeof window === 'undefined') return null;
  try {
    const cap = (window as CapacitorWindow).Capacitor;
    return cap?.Plugins?.ZoneUpdater ?? null;
  } catch {
    return null;
  }
}

function readDismissedVersionCode(): number | null {
  try {
    const raw = window.localStorage.getItem(DISMISSED_VERSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function saveDismissedVersionCode(versionCode: number): void {
  try {
    window.localStorage.setItem(DISMISSED_VERSION_STORAGE_KEY, String(versionCode));
  } catch {
    // Ignore storage failures in restricted WebViews
  }
}

async function resolveInstalledAppInfo(
  latest: RemoteAppVersionInfo,
): Promise<{ info: ZoneUpdaterAppInfo; isLegacy: boolean }> {
  const updater = getZoneUpdaterPlugin();
  if (updater && typeof updater.getAppInfo === 'function') {
    const info = await Promise.resolve(updater.getAppInfo());
    if (info && typeof info.versionCode === 'number') {
      return { info, isLegacy: false };
    }
  }
  return {
    isLegacy: true,
    info: {
      appId: latest.appId,
      versionCode: 2,
      versionName: '1.1.0',
      canInstallPackages: true,
    },
  };
}

function resolvePrimaryActionLabel(phase: UpdateUiPhase, isAr: boolean): string {
  if (phase === 'downloading' || phase === 'verifying') {
    return isAr ? 'جاري التحديث...' : 'Updating...';
  }
  if (phase === 'error') {
    return isAr ? 'إعادة المحاولة' : 'Retry Update';
  }
  return isAr ? 'تحديث الآن' : 'Update Now';
}

function resolveInstallingMessage(isLegacy: boolean, isAr: boolean): string {
  if (isLegacy) {
    return isAr
      ? 'جاري تحميل النسخة الجديدة — اضغط على الملف بعد التحميل لتثبيت التحديث.'
      : 'Downloading the new APK — tap the downloaded file to complete the update.';
  }
  return isAr
    ? 'تم التحميل بنجاح! اختر "تحديث / Update" من نافذة التثبيت.'
    : 'Download complete! Tap "Update" in the Android installer prompt.';
}

function UpToDateToast({
  isAr,
  installedInfo,
}: {
  isAr: boolean;
  installedInfo: ZoneUpdaterAppInfo | null;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="app-update-toast"
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed bottom-20 md:bottom-6 inset-x-4 sm:inset-x-auto sm:end-6 sm:w-80 z-[70] rounded-2xl bg-card border border-emerald-500/30 shadow-lg px-4 py-3 flex items-center gap-3 zone-sheet-in"
    >
      <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-foreground">
          {isAr ? 'التطبيق محدث لآخر إصدار' : 'You are on the latest version'}
        </p>
        {installedInfo && (
          <p className="text-[11px] text-muted-foreground">
            ZONE ERP v{installedInfo.versionName}
          </p>
        )}
      </div>
    </div>
  );
}

function UpdateProgressSection({
  phase,
  isAr,
  progress,
  downloadedBytes,
  totalBytes,
}: {
  phase: 'downloading' | 'verifying';
  isAr: boolean;
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
}) {
  const clamped = Math.max(4, Math.min(100, progress));
  const barStyle = useMemo(() => ({ width: `${clamped}%` }), [clamped]);
  const isVerifying = phase === 'verifying';

  return (
    <div className="space-y-2" data-testid="app-update-progress">
      <div className="flex items-center justify-between text-xs font-semibold">
        <span className="text-foreground flex items-center gap-1.5">
          {isVerifying ? (
            <>
              <ShieldCheck size={14} className="text-emerald-600" />
              {isAr ? 'جاري التحقق من سلامة الملف...' : 'Verifying package integrity...'}
            </>
          ) : (
            <>
              <RefreshCw size={14} className="animate-spin text-primary" />
              {isAr ? 'جاري تحميل التحديث...' : 'Downloading update...'}
            </>
          )}
        </span>
        <span className="m3-num text-primary font-bold">{progress}%</span>
      </div>
      <div className="w-full h-2.5 rounded-full bg-secondary overflow-hidden">
        <div
          className="h-full bg-primary rounded-full transition-[width] duration-150"
          style={barStyle}
        />
      </div>
      {totalBytes > 0 && (
        <p dir="ltr" className="text-[11px] text-muted-foreground m3-num text-start">
          {formatApkBytes(downloadedBytes)} / {formatApkBytes(totalBytes)}
        </p>
      )}
    </div>
  );
}

function UpdateStatusNotice({
  phase,
  isAr,
  isLegacyNativeShell,
  errorMessage,
}: {
  phase: UpdateUiPhase;
  isAr: boolean;
  isLegacyNativeShell: boolean;
  errorMessage: string | null;
}) {
  if (phase === 'needs_permission') {
    return (
      <div className="rounded-2xl bg-amber-500/10 border border-amber-500/25 p-3.5 space-y-2">
        <p className="text-xs font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
          <Settings size={14} className="shrink-0" />
          {isAr
            ? 'فعّل إذن تثبيت التطبيقات من هذا المصدر'
            : 'Allow installing updates from this app'}
        </p>
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          {isAr
            ? 'بعد تفعيل "السماح من هذا المصدر" والرجوع للتطبيق، سيبدأ التثبيت تلقائياً.'
            : 'Enable "Allow from this source" in Android settings, then return to ZONE ERP to install automatically.'}
        </p>
      </div>
    );
  }

  if (phase === 'installing') {
    return (
      <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/25 p-3.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
        <CheckCircle2 size={16} className="shrink-0" />
        <span>{resolveInstallingMessage(isLegacyNativeShell, isAr)}</span>
      </div>
    );
  }

  if (phase === 'error' && errorMessage) {
    return (
      <div className="rounded-2xl bg-destructive/10 border border-destructive/25 p-3.5 text-xs font-medium text-destructive flex items-start gap-2">
        <AlertCircle size={15} className="shrink-0 mt-0.5" />
        <span>{errorMessage}</span>
      </div>
    );
  }

  return null;
}

function UpdateModalHeader({
  isAr,
  installedInfo,
  remoteInfo,
  canDismiss,
  onDismiss,
}: {
  isAr: boolean;
  installedInfo: ZoneUpdaterAppInfo | null;
  remoteInfo: RemoteAppVersionInfo | null;
  canDismiss: boolean;
  onDismiss: () => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-2xl bg-primary/12 text-primary flex items-center justify-center shrink-0">
          <Sparkles size={20} />
        </div>
        <div>
          <h2
            id="zone-update-dialog-title"
            className="text-base font-extrabold text-foreground"
          >
            {isAr ? 'تحديث جديد متوفر للتطبيق' : 'New App Update Available'}
          </h2>
          {remoteInfo && (
            <p dir="ltr" className="text-xs text-muted-foreground mt-0.5 text-start">
              {installedInfo ? `v${installedInfo.versionName} → ` : ''}
              <span className="font-bold text-primary">v{remoteInfo.versionName}</span>
              {remoteInfo.fileSize > 0 ? ` • ${formatApkBytes(remoteInfo.fileSize)}` : ''}
            </p>
          )}
        </div>
      </div>

      {canDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={isAr ? 'إغلاق' : 'Close'}
          className="w-8 h-8 rounded-xl hover:bg-secondary flex items-center justify-center text-muted-foreground transition-colors shrink-0"
        >
          <X size={16} />
        </button>
      )}
    </div>
  );
}

function UpdateModalDialog({
  isAr,
  phase,
  installedInfo,
  remoteInfo,
  progress,
  downloadedBytes,
  totalBytes,
  isLegacyNativeShell,
  errorMessage,
  onStartUpdate,
  onOpenPermissionSettings,
  onDismiss,
}: {
  isAr: boolean;
  phase: UpdateUiPhase;
  installedInfo: ZoneUpdaterAppInfo | null;
  remoteInfo: RemoteAppVersionInfo | null;
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
  isLegacyNativeShell: boolean;
  errorMessage: string | null;
  onStartUpdate: () => void;
  onOpenPermissionSettings: () => void;
  onDismiss: () => void;
}) {
  const forceUpdate =
    installedInfo && remoteInfo
      ? isForceUpdateRequired(installedInfo.versionCode, remoteInfo.minSupportedVersionCode)
      : false;
  const isBusy = phase === 'downloading' || phase === 'verifying';
  const canDismiss = !forceUpdate && !isBusy;
  const primaryLabel = resolvePrimaryActionLabel(phase, isAr);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="zone-update-dialog-title"
      data-testid="app-update-modal"
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[80] bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] zone-fade-in"
    >
      <div className="w-full max-w-md rounded-3xl bg-card border border-border shadow-2xl overflow-hidden zone-sheet-in">
        <div className="p-5 sm:p-6 space-y-4">
          <UpdateModalHeader
            isAr={isAr}
            installedInfo={installedInfo}
            remoteInfo={remoteInfo}
            canDismiss={canDismiss}
            onDismiss={onDismiss}
          />

          {remoteInfo && (
            <div className="rounded-2xl bg-secondary/60 border border-border/70 p-3.5 text-xs leading-relaxed text-foreground/90">
              {isAr ? remoteInfo.releaseNotes.ar : remoteInfo.releaseNotes.en}
            </div>
          )}

          {(phase === 'downloading' || phase === 'verifying') && (
            <UpdateProgressSection
              phase={phase}
              isAr={isAr}
              progress={progress}
              downloadedBytes={downloadedBytes}
              totalBytes={totalBytes}
            />
          )}

          <UpdateStatusNotice
            phase={phase}
            isAr={isAr}
            isLegacyNativeShell={isLegacyNativeShell}
            errorMessage={errorMessage}
          />

          <div className="flex items-center gap-2.5 pt-1">
            {phase === 'needs_permission' ? (
              <button
                type="button"
                onClick={onOpenPermissionSettings}
                className="flex-1 h-11 rounded-xl bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center gap-2 hover:opacity-95 transition-opacity"
              >
                <Settings size={15} />
                <span>{isAr ? 'فتح إعدادات الإذن' : 'Open Permission Settings'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartUpdate}
                disabled={isBusy}
                className="flex-1 h-11 rounded-xl bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center gap-2 hover:opacity-95 transition-opacity disabled:opacity-60"
              >
                {isBusy ? (
                  <RefreshCw size={15} className="animate-spin" />
                ) : (
                  <Download size={15} />
                )}
                <span>{primaryLabel}</span>
              </button>
            )}

            {canDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                className="h-11 px-4 rounded-xl bg-secondary hover:bg-secondary/80 text-foreground text-xs font-semibold transition-colors"
              >
                {isAr ? 'لاحقاً' : 'Later'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AppUpdateManager() {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const { theme } = useMobileTheme();
  const isNative = useSyncExternalStore(
    subscribeNoop,
    getIsNativeAndroid,
    getServerIsNativeAndroid,
  );

  const [phase, setPhase] = useState<UpdateUiPhase>('idle');
  const [installedInfo, setInstalledInfo] = useState<ZoneUpdaterAppInfo | null>(null);
  const [remoteInfo, setRemoteInfo] = useState<RemoteAppVersionInfo | null>(null);
  const [progress, setProgress] = useState(0);
  const [downloadedBytes, setDownloadedBytes] = useState(0);
  const [totalBytes, setTotalBytes] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLegacyNativeShell, setIsLegacyNativeShell] = useState(false);

  const checkingRef = useRef(false);
  const upToDateTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isNative) return;
    const updater = getZoneUpdaterPlugin();
    if (!updater || typeof updater.setTopBarColor !== 'function') return;

    const isDark = theme === 'dark';
    try {
      void Promise.resolve(
        updater.setTopBarColor({
          color: isDark ? '#171B22' : '#FFFFFF',
          darkIcons: !isDark,
        }),
      ).catch(() => {});
    } catch {
      // Ignore native bridge theming failures
    }
  }, [isNative, theme]);

  const applyNativeStatusEvent = useCallback(
    (event: ZoneUpdaterStatusEvent) => {
      if (typeof event.progress === 'number') setProgress(event.progress);
      if (typeof event.downloadedBytes === 'number') setDownloadedBytes(event.downloadedBytes);
      if (typeof event.totalBytes === 'number' && event.totalBytes > 0) {
        setTotalBytes(event.totalBytes);
      }

      if (event.stage === 'error') {
        setErrorMessage(
          event.message ||
            (isAr ? 'حدث خطأ أثناء تحميل التحديث.' : 'An error occurred while downloading the update.'),
        );
        setPhase('error');
        return;
      }

      setErrorMessage(null);
      setPhase(event.stage);
    },
    [isAr],
  );

  useEffect(() => {
    if (!isNative) return;
    const updater = getZoneUpdaterPlugin();
    if (!updater?.addListener) return;

    return attachNativePluginListener(updater.addListener.bind(updater), applyNativeStatusEvent);
  }, [applyNativeStatusEvent, isNative]);

  const showUpToDateToast = useCallback(() => {
    setPhase('up_to_date');
    if (upToDateTimerRef.current) {
      window.clearTimeout(upToDateTimerRef.current);
    }
    upToDateTimerRef.current = window.setTimeout(() => {
      setPhase((prev) => (prev === 'up_to_date' ? 'idle' : prev));
    }, 3500);
  }, []);

  const checkForUpdate = useCallback(
    async (manual: boolean) => {
      if (!isNative || checkingRef.current) return;
      checkingRef.current = true;

      try {
        const response = await fetch('/api/app-version', {
          method: 'GET',
          cache: 'no-store',
          credentials: 'same-origin',
        });
        if (!response.ok) return;

        const latest = (await response.json()) as RemoteAppVersionInfo;
        setRemoteInfo(latest);
        if (latest.fileSize > 0) setTotalBytes(latest.fileSize);

        const { info: current, isLegacy } = await resolveInstalledAppInfo(latest);
        setIsLegacyNativeShell(isLegacy);
        setInstalledInfo(current);

        if (!isUpdateAvailable(current, latest)) {
          if (manual) showUpToDateToast();
          return;
        }

        const forceUpdate = isForceUpdateRequired(
          current.versionCode,
          latest.minSupportedVersionCode,
        );
        const shouldShow =
          manual ||
          shouldAutoPromptUpdate({
            latestVersionCode: latest.versionCode,
            dismissedVersionCode: readDismissedVersionCode(),
            forceUpdate,
          });

        if (shouldShow) {
          setErrorMessage(null);
          setProgress(0);
          setPhase('prompt');
        }
      } catch {
        if (manual) {
          setErrorMessage(
            isAr
              ? 'تعذّر التحقق من التحديثات حالياً. تأكد من اتصالك بالإنترنت.'
              : 'Could not check for updates right now. Please check your connection.',
          );
          setPhase('error');
        }
      } finally {
        checkingRef.current = false;
      }
    },
    [isAr, isNative, showUpToDateToast],
  );

  useEffect(() => {
    if (!isNative) return;
    const timer = window.setTimeout(() => {
      void checkForUpdate(false);
    }, 1200);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdate(false);
      }
    };
    const onManualCheck = () => {
      void checkForUpdate(true);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener(MANUAL_CHECK_EVENT, onManualCheck);

    return () => {
      window.clearTimeout(timer);
      if (upToDateTimerRef.current) window.clearTimeout(upToDateTimerRef.current);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener(MANUAL_CHECK_EVENT, onManualCheck);
    };
  }, [checkForUpdate, isNative]);

  const handleStartUpdate = useCallback(async () => {
    if (!remoteInfo) return;
    const downloadUrl = resolveApkDownloadUrl(remoteInfo.apkUrl, window.location.origin);
    if (!downloadUrl) {
      setErrorMessage(isAr ? 'رابط التحديث غير صالح.' : 'Invalid update download URL.');
      setPhase('error');
      return;
    }

    const updater = getZoneUpdaterPlugin();
    if (!updater || typeof updater.downloadAndInstall !== 'function') {
      setPhase('installing');
      window.location.assign(downloadUrl);
      return;
    }

    setErrorMessage(null);
    setProgress(0);
    setDownloadedBytes(0);
    setPhase('downloading');

    try {
      await Promise.resolve(
        updater.downloadAndInstall({
          url: downloadUrl,
          sha256: remoteInfo.sha256 ?? undefined,
        }),
      );
    } catch (err) {
      const fallbackMsg = isAr
        ? 'تعذّر تحميل التحديث. حاول مرة أخرى.'
        : 'Unable to download the update. Please try again.';
      setErrorMessage(err instanceof Error && err.message ? err.message : fallbackMsg);
      setPhase('error');
    }
  }, [isAr, remoteInfo]);

  const handleOpenPermissionSettings = useCallback(async () => {
    const updater = getZoneUpdaterPlugin();
    if (!updater || typeof updater.openInstallPermissionSettings !== 'function') return;
    try {
      await Promise.resolve(updater.openInstallPermissionSettings());
    } catch {
      // Ignore if OEM blocks settings intent
    }
  }, []);

  const handleDismiss = useCallback(() => {
    if (remoteInfo) saveDismissedVersionCode(remoteInfo.versionCode);
    setPhase('idle');
    setErrorMessage(null);
  }, [remoteInfo]);

  if (!isNative || phase === 'idle') return null;

  if (phase === 'up_to_date') {
    return <UpToDateToast isAr={isAr} installedInfo={installedInfo} />;
  }

  return (
    <UpdateModalDialog
      isAr={isAr}
      phase={phase}
      installedInfo={installedInfo}
      remoteInfo={remoteInfo}
      progress={progress}
      downloadedBytes={downloadedBytes}
      totalBytes={totalBytes}
      isLegacyNativeShell={isLegacyNativeShell}
      errorMessage={errorMessage}
      onStartUpdate={handleStartUpdate}
      onOpenPermissionSettings={handleOpenPermissionSettings}
      onDismiss={handleDismiss}
    />
  );
}

export function AppUpdateSidebarButton({
  isAr,
  collapsed = false,
  onAfterClick,
}: {
  isAr: boolean;
  collapsed?: boolean;
  onAfterClick?: () => void;
}) {
  const isNative = useSyncExternalStore(
    subscribeNoop,
    getIsNativeAndroid,
    getServerIsNativeAndroid,
  );
  const [versionLabel, setVersionLabel] = useState<string | null>(null);

  useEffect(() => {
    if (!isNative) return;
    const updater = getZoneUpdaterPlugin();
    if (!updater || typeof updater.getAppInfo !== 'function') return;
    let cancelled = false;
    try {
      void Promise.resolve(updater.getAppInfo())
        .then((info) => {
          if (!cancelled && info?.versionName) setVersionLabel(`v${info.versionName}`);
        })
        .catch(() => {});
    } catch {
      // Ignore native bridge read failures
    }
    return () => {
      cancelled = true;
    };
  }, [isNative]);

  const handleManualCheck = useCallback(() => {
    window.dispatchEvent(new CustomEvent(MANUAL_CHECK_EVENT));
    onAfterClick?.();
  }, [onAfterClick]);

  if (!isNative) return null;

  const label = isAr ? 'تحديث التطبيق' : 'Check Updates';

  return (
    <button
      type="button"
      onClick={handleManualCheck}
      title={collapsed ? label : undefined}
      className={clsx(
        'flex items-center gap-3 w-full min-h-[40px] rounded-xl text-primary bg-primary/10 hover:bg-primary/15 transition-colors',
        collapsed ? 'md:justify-center px-2' : 'px-3.5 py-2',
      )}
    >
      <RefreshCw size={16} className="shrink-0" />
      {!collapsed && (
        <span className="flex-1 flex items-center justify-between gap-2 min-w-0">
          <span className="font-bold text-xs whitespace-nowrap truncate">{label}</span>
          {versionLabel && (
            <span className="text-[10px] font-mono opacity-80 shrink-0">{versionLabel}</span>
          )}
        </span>
      )}
    </button>
  );
}
