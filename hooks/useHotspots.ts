'use client';

import { useAppStore } from '@/store/useAppStore';
import { useEffect, useState } from 'react';
import { auth } from '@/lib/firebase';
import type { Hotspot } from '@/lib/hotspots';

export type HotspotData = { hotspots: Hotspot[]; learned: boolean };
const EMPTY: HotspotData = { hotspots: [], learned: false };
const REFRESH_MS = 10 * 60_000;

// Una sola consulta compartida entre el mapa y la tarjeta del conductor
const store: Record<string, { at: number; data: HotspotData; inflight?: Promise<void> }> = {};
const subs = new Set<() => void>();

function load(kind: string) {
  const region = useAppStore.getState().regionId;
  const s = (store[`${region}:${kind}`] ??= { at: 0, data: EMPTY });
  if (s.inflight || Date.now() - s.at < REFRESH_MS) return;
  s.inflight = (async () => {
    try {
      const t = await auth.currentUser?.getIdToken();
      if (!t) return;
      const j = await fetch(`/api/driver/hotspots?kind=${kind}&region=${region}`, { headers: { Authorization: `Bearer ${t}` } }).then((r) => r.json());
      if (j?.ok) { s.data = { hotspots: j.hotspots || [], learned: !!j.learned }; s.at = Date.now(); subs.forEach((f) => f()); }
    } catch { /* sin red: se queda con lo último */ } finally { s.inflight = undefined; }
  })();
}

/** Zonas calientes para el conductor; se renuevan cada 10 min mientras está en línea. */
export function useHotspots(enabled: boolean, kind: 'ride' | 'delivery' = 'ride'): HotspotData {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const f = () => bump((n) => n + 1);
    subs.add(f);
    load(kind);
    const timer = setInterval(() => load(kind), 60_000);
    return () => { subs.delete(f); clearInterval(timer); };
  }, [enabled, kind]);
  return enabled ? store[`${useAppStore.getState().regionId}:${kind}`]?.data ?? EMPTY : EMPTY;
}
