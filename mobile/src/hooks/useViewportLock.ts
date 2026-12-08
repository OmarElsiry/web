'use client';

import { useEffect } from 'react';

/**
 * Locks the outer document viewport while an app shell (Mobile App or Website Dashboard)
 * is mounted so the browser page itself never scrolls past the fixed header/bottom nav.
 * Scrollable content lives strictly inside the shell's inner `<main>` viewport.
 */
export function useViewportLock() {
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add('zone-viewport-locked');

    const resetOuterScroll = () => {
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0);
      }
    };

    resetOuterScroll();
    window.addEventListener('resize', resetOuterScroll, { passive: true });
    window.addEventListener('orientationchange', resetOuterScroll, { passive: true });

    return () => {
      html.classList.remove('zone-viewport-locked');
      window.removeEventListener('resize', resetOuterScroll);
      window.removeEventListener('orientationchange', resetOuterScroll);
    };
  }, []);
}
