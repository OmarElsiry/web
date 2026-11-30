'use client';

import { useEffect } from 'react';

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

  return null;
}
