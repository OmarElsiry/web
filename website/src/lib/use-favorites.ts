'use client';

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { syncFavorites } from '@/app/actions/favorites';
import { readFavorites } from './sale-checkout';

const empty = new Set<string>();
type Pending = Record<string, boolean>;

function load(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function pendingChanges(key: string): Pending {
  try {
    const data = JSON.parse(load(key) || '{}');
    return Object.fromEntries(Object.entries(data).filter(([, v]) => typeof v === 'boolean')) as Pending;
  } catch {
    return {};
  }
}

function createFavorites(owner: string) {
  const key = 'zone:sale-favorites:' + owner;
  const pendingKey = key + ':pending';
  let ids = readFavorites(load(key));
  let pending = pendingChanges(pendingKey);
  let legacy = load(key + ':imported') ? [] : [...ids];
  let busy = false;
  let again = false;
  const listeners = new Set<() => void>();

  function publish(next: Set<string>) {
    ids = next;
    try {
      localStorage.setItem(key, JSON.stringify([...ids]));
      localStorage.setItem(pendingKey, JSON.stringify(pending));
    } catch {
      /* Private browsing can restrict storage. Keep the session state. */
    }
    listeners.forEach((fn) => fn());
  }

  function reconcile(sent: Pending, remote: string[]) {
    legacy = [];
    try {
      localStorage.setItem(key + ':imported', '1');
    } catch {
      /* session only */
    }
    const next = new Set(remote);
    for (const [id, active] of Object.entries(pending)) {
      if (sent[id] === active) delete pending[id];
      else if (active) next.add(id);
      else next.delete(id);
    }
    publish(next);
  }

  async function refresh() {
    if (!owner || !navigator.onLine) return;
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    const sent = { ...pending };
    try {
      const result = await syncFavorites(owner, sent, legacy);
      if ('ids' in result) reconcile(sent, result.ids);
    } catch {
      /* Retry pending operations when the connection returns. */
    } finally {
      busy = false;
      if (again) {
        again = false;
        void refresh();
      }
    }
  }

  function toggle(id: string) {
    if (!owner) return;
    const next = new Set(ids);
    const active = !next.has(id);
    if (active) next.add(id);
    else next.delete(id);
    pending = { ...pending, [id]: active };
    publish(next);
    void refresh();
  }

  function start() {
    const visible = () => {
      if (!document.hidden) void refresh();
    };
    const storage = (event: StorageEvent) => {
      if (event.key !== key || Object.keys(pending).length) return;
      ids = readFavorites(event.newValue);
      listeners.forEach((fn) => fn());
    };
    visible();
    const timer = window.setInterval(visible, 15000);
    window.addEventListener('online', refresh);
    window.addEventListener('focus', visible);
    window.addEventListener('storage', storage);
    document.addEventListener('visibilitychange', visible);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', refresh);
      window.removeEventListener('focus', visible);
      window.removeEventListener('storage', storage);
      document.removeEventListener('visibilitychange', visible);
    };
  }

  return {
    start,
    toggle,
    snapshot: () => ids,
    subscribe: (fn: () => void) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}

export function useFavorites(userId?: string) {
  const store = useMemo(() => createFavorites(userId || ''), [userId]);
  const ids = useSyncExternalStore(store.subscribe, store.snapshot, () => empty);
  useEffect(() => store.start(), [store]);
  return { ids, toggle: store.toggle };
}
