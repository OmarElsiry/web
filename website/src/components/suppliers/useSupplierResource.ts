'use client';

import { useEffect, useState } from 'react';

export function useSupplierResource<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [loadError, setLoadError] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    load().then(
      (result) => {
        if (!active) return;
        setData(result);
        setLoadError(false);
      },
      () => { if (active) setLoadError(true); },
    );
    return () => { active = false; };
  }, [load, revision]);

  const refresh = () => setRevision((value) => value + 1);
  return { data, loadError, refresh };
}
