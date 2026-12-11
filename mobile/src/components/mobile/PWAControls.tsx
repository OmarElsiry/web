'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Download, WifiOff, CheckCircle2 } from 'lucide-react';
import { useLocale } from 'next-intl';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function subscribeStandalone(onStoreChange: () => void) {
  if (typeof window === 'undefined') return () => {};
  const mq = window.matchMedia('(display-mode: standalone)');
  mq.addEventListener?.('change', onStoreChange);
  window.addEventListener('appinstalled', onStoreChange);
  return () => {
    mq.removeEventListener?.('change', onStoreChange);
    window.removeEventListener('appinstalled', onStoreChange);
  };
}

function getStandaloneSnapshot() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function subscribeOnline(onStoreChange: () => void) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('online', onStoreChange);
  window.addEventListener('offline', onStoreChange);
  return () => {
    window.removeEventListener('online', onStoreChange);
    window.removeEventListener('offline', onStoreChange);
  };
}

function getOnlineSnapshot() {
  return typeof navigator !== 'undefined' ? navigator.onLine : true;
}

const getServerFalse = () => false;
const getServerTrue = () => true;

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [acceptedInstall, setAcceptedInstall] = useState(false);
  const standaloneMode = useSyncExternalStore(subscribeStandalone, getStandaloneSnapshot, getServerFalse);
  const isInstalled = acceptedInstall || standaloneMode;

  useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setAcceptedInstall(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setAcceptedInstall(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    install,
  };
}

export function PWAInstallCard() {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [showManualHint, setShowManualHint] = useState(false);

  if (isInstalled) {
    return (
      <div className="flex items-center gap-3 p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300 text-sm">
        <CheckCircle2 size={20} className="shrink-0" />
        <span className="font-medium">
          {isAr
            ? 'تطبيق ZONE ERP مثبّت ويعمل بوضع التطبيق المستقل.'
            : 'ZONE ERP is installed and running in standalone mode.'}
        </span>
      </div>
    );
  }

  return (
    <div className="p-4 rounded-2xl bg-white dark:bg-[#181B21] border border-neutral-200 dark:border-neutral-800 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
            {isAr ? 'تثبيت تطبيق أندرويد (PWA)' : 'Install Android App (PWA)'}
          </div>
          <p className="text-xs text-muted-foreground dark:text-neutral-400 mt-0.5">
            {isAr
              ? 'أضف ZONE ERP للشاشة الرئيسية لتشغيله بملء الشاشة كأبليكيشن أندرويد.'
              : 'Add ZONE ERP to your Android home screen for full-screen app launch.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (isInstallable) {
              void install();
            } else {
              setShowManualHint((prev) => !prev);
            }
          }}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 active:scale-[0.98] transition-transform"
        >
          <Download size={16} />
          {isAr ? 'تثبيت' : 'Install'}
        </button>
      </div>

      {showManualHint && !isInstallable && (
        <div className="text-xs text-neutral-600 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800/70 rounded-xl p-3 leading-relaxed">
          {isAr
            ? 'من متصفح Chrome على أندرويد: اضغط على قائمة النقاط الثلاث أعلى المتصفح ثم اختر "تثبيت التطبيق" أو "الإضافة إلى الشاشة الرئيسية".'
            : 'In Android Chrome: tap the 3-dot browser menu and choose "Install app" or "Add to Home screen".'}
        </div>
      )}
    </div>
  );
}

export function OfflineIndicator() {
  const locale = useLocale();
  const isAr = locale === 'ar';
  const isOnline = useSyncExternalStore(subscribeOnline, getOnlineSnapshot, getServerTrue);

  if (isOnline) return null;

  return (
    <div
      role="alert"
      className="shrink-0 w-full bg-amber-600 text-white text-xs font-semibold px-4 py-2"
    >
      <div className="max-w-5xl mx-auto flex items-center justify-center gap-2">
        <WifiOff size={15} className="shrink-0" />
        <span>
          {isAr
            ? 'لا يوجد اتصال بالإنترنت — تحقق من الشبكة قبل حفظ العمليات.'
            : 'You are offline — reconnect before submitting orders or refunds.'}
        </span>
      </div>
    </div>
  );
}
