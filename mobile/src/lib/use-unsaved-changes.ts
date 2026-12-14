'use client';

import { useCallback, useEffect } from 'react';

// A dialog and its page may both guard the same gesture.
let answer:boolean|undefined;
export function confirmLoss(locale:string) {
  if (answer===undefined) {
    answer=window.confirm(locale.startsWith('ar')
      ? 'عند المغادرة ستفقد التغييرات غير المحفوظة. هل تريد المتابعة؟'
      : 'You will lose your unsaved changes. Continue?');
    window.setTimeout(()=>{answer=undefined},0);
  }
  return answer;
}

// Next links are intercepted before the router handles the click. A browser
// Back/Forward traversal has already changed location by the time popstate fires.
export function useUnsavedChanges(hasChanges: boolean, locale: string, saved = false) {
  const dirty = hasChanges && !saved;
  const confirmDiscard = useCallback(() => !dirty || confirmLoss(locale), [dirty, locale]);

  useEffect(() => {
    if (!dirty) return;

    const url = new URL(window.location.href);
    const state = window.history.state;
    const navigation = (window as Window & { navigation?: { currentEntry?: NavigationHistoryEntry } }).navigation;
    const index = navigation?.currentEntry?.index;
    let restoring = false;

    function samePage(target: URL | HTMLAnchorElement) {
      return target.origin === url.origin && target.pathname === url.pathname && target.search === url.search;
    }

    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest('[data-leave]')) {
        if (!confirmDiscard()) {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
        return;
      }
      const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]');
      if (!link || link.download || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
      if (link.origin !== url.origin || samePage(link) || confirmDiscard()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }

    function onPop(event: PopStateEvent) {
      if (restoring) {
        restoring = false;
        event.stopImmediatePropagation();
        return;
      }
      if (samePage(new URL(window.location.href)) || confirmDiscard()) return;
      event.stopImmediatePropagation();
      const current = navigation?.currentEntry?.index;
      if (index !== undefined && current !== undefined && index !== current) {
        restoring = true;
        window.history.go(index - current);
      } else {
        // Older WebViews cannot tell whether the user pressed Back or Forward.
        window.history.pushState(state, '', url.href);
      }
    }

    function onUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }

    document.addEventListener('click', onClick, true);
    window.addEventListener('popstate', onPop, true);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('popstate', onPop, true);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [dirty, confirmDiscard]);

  return confirmDiscard;
}
