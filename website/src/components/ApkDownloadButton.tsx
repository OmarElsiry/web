'use client';

import { useState, useCallback, useSyncExternalStore } from 'react';
import { Download, Loader2, Check, AlertCircle } from 'lucide-react';
import clsx from 'clsx';
import { ANDROID_MOBILE_DOWNLOAD } from '@/lib/app-version';

const subscribeNoop = () => () => {};

function getIsNativePlatform(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const cap = (window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    return Boolean(cap?.isNativePlatform?.());
  } catch {
    return false;
  }
}

function getServerIsNativePlatform(): boolean {
  return false;
}

interface ApkDownloadButtonProps {
  isAr: boolean;
  variant?: 'toolbar' | 'sidebar' | 'menu';
  collapsed?: boolean;
  onComplete?: () => void;
}

export function ApkDownloadButton({
  isAr,
  variant = 'toolbar',
  collapsed = false,
  onComplete,
}: ApkDownloadButtonProps) {
  const [status, setStatus] = useState<'idle' | 'downloading' | 'done' | 'error'>('idle');
  const isNativeApp = useSyncExternalStore(
    subscribeNoop,
    getIsNativePlatform,
    getServerIsNativePlatform,
  );

  const handleDownload = useCallback(async () => {
    if (status === 'downloading') return;
    setStatus('downloading');
    try {
      const response = await fetch(`/${ANDROID_MOBILE_DOWNLOAD.filename}`, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = ANDROID_MOBILE_DOWNLOAD.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
      setStatus('done');
      onComplete?.();
      window.setTimeout(() => setStatus('idle'), 3000);
    } catch {
      setStatus('error');
      window.setTimeout(() => setStatus('idle'), 4000);
    }
  }, [onComplete, status]);

  if (isNativeApp) {
    return null;
  }

  const label = (() => {
    if (status === 'downloading') return isAr ? 'جاري التحميل...' : 'Downloading...';
    if (status === 'done') return isAr ? 'تم تحميل APK' : 'APK Downloaded';
    if (status === 'error') return isAr ? 'فشل التحميل' : 'Download Failed';
    return isAr
      ? `تحميل Android ${ANDROID_MOBILE_DOWNLOAD.version}`
      : `Download Android ${ANDROID_MOBILE_DOWNLOAD.version}`;
  })();

  const icon = (() => {
    if (status === 'downloading') return <Loader2 size={15} className="animate-spin shrink-0" />;
    if (status === 'done') return <Check size={15} className="shrink-0 text-emerald-600" />;
    if (status === 'error') return <AlertCircle size={15} className="shrink-0 text-destructive" />;
    return <Download size={15} className="shrink-0 text-primary" />;
  })();

  if (variant === 'menu') {
    return (
      <button
        type="button"
        onClick={handleDownload}
        disabled={status === 'downloading'}
        className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-secondary text-xs font-semibold transition-colors text-start disabled:opacity-60"
      >
        {icon}
        <span>{label}</span>
      </button>
    );
  }

  if (variant === 'sidebar') {
    return (
      <button
        type="button"
        onClick={handleDownload}
        disabled={status === 'downloading'}
        title={collapsed ? label : undefined}
        className={clsx(
          'flex items-center gap-3 w-full min-h-[40px] rounded-xl text-primary bg-primary/10 hover:bg-primary/15 transition-colors disabled:opacity-60',
          collapsed ? 'md:justify-center px-2' : 'px-3.5 py-2',
        )}
      >
        {icon}
        {!collapsed && <span className="font-bold text-xs whitespace-nowrap">{label}</span>}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={status === 'downloading'}
      className="h-10 px-3.5 rounded-xl bg-primary/10 border border-primary/25 hover:bg-primary/15 text-primary text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-60"
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
