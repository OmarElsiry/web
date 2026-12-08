'use client';

import { useEffect } from 'react';
import { syncTopSafeAreaInset } from '@/lib/mobile-safe-area';

export function LocaleDocumentSync({ locale }: { locale: string }) {
  useEffect(() => {
    const dir = locale === 'ar' ? 'rtl' : 'ltr';
    if (document.documentElement.lang !== locale) {
      document.documentElement.lang = locale;
    }
    if (document.documentElement.dir !== dir) {
      document.documentElement.dir = dir;
    }
  }, [locale]);

  useEffect(() => {
    syncTopSafeAreaInset();
    const handleResize = () => {
      syncTopSafeAreaInset();
    };
    window.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener('orientationchange', handleResize, { passive: true });
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, []);

  return null;
}
