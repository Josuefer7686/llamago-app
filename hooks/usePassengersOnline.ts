'use client';

import { useEffect, useState } from 'react';
import { auth } from '@/lib/firebase';
import { useAppStore } from '@/store/useAppStore';

export type PassengersOnline = { count: number; points: { lat: number; lng: number }[] };
const EMPTY: PassengersOnline = { count: 0, points: [] };
let cache: { region: string; at: number; data: PassengersOnline } | null = null;
let inflight = false;
const subs = new Set<() => void>();

async function load() {
  const region = useAppStore.getState().regionId;
  if (inflight || (cache && cache.region === region && Date.now() - cache.at < 25_000)) return;
  inflight = true;
  try {
    const t = await auth.currentUser?.getIdToken();
    if (!t) return;
    const j = await fetch(`/api/driver/passengers-online?region=${region}`, { headers: { Authorization: `Bearer ${t}` } }).then((r) => r.json());
    if (j?.ok) { cache = { region, at: Date.now(), data: { count: j.count || 0, points: j.points || [] } }; subs.forEach((f) => f()); }
  } catch { /* sin red: se queda con lo último */ } finally { inflight = false; }
}

/** Pasajeros con la app abierta (para el conductor). Se renueva cada 30 s con la pantalla visible. */
export function usePassengersOnline(enabled: boolean): PassengersOnline {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const f = () => bump((n) => n + 1);
    subs.add(f);
    void load();
    const t = setInterval(() => { if (!document.hidden) void load(); }, 30_000);
    return () => { subs.delete(f); clearInterval(t); };
  }, [enabled]);
  const region = useAppStore((s) => s.regionId);
  return enabled && cache && cache.region === region ? cache.data : EMPTY;
}
