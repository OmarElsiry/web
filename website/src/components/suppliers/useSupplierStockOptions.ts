'use client';

import { useEffect, useState } from 'react';
import { getLocations } from '@/app/actions/incoming';
import { getProducts } from '@/app/actions/sales';

export function useSupplierStockOptions(load: boolean) {
  const [products, setProducts] = useState<Array<{ id: string; name: string; sku: string }>>([]);
  const [locations, setLocations] = useState<Array<{ id: string; name: string }>>([]);

  useEffect(() => {
    if (!load) return;
    let active = true;
    Promise.all([getProducts(), getLocations()]).then(([nextProducts, nextLocations]) => {
      if (!active) return;
      setProducts(Array.isArray(nextProducts) ? nextProducts : []);
      setLocations(Array.isArray(nextLocations) ? nextLocations : []);
    }).catch(() => {});
    return () => { active = false; };
  }, [load]);

  return { products, locations };
}
