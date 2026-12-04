'use client';

import { useEffect, useState } from 'react';
import { loadScz, sczLoaded, type SczIndex } from '@/lib/sczPlaces';

/** Lugares de Santa Cruz (solo se descargan cuando el teléfono está allá). */
export function useSczIndex(enabled: boolean): SczIndex | null {
  const [idx, setIdx] = useState<SczIndex | null>(sczLoaded());
  useEffect(() => {
    if (!enabled || idx) return;
    let dead = false;
    void loadScz().then((i) => { if (!dead && i) setIdx(i); });
    return () => { dead = true; };
  }, [enabled, idx]);
  return idx;
}
