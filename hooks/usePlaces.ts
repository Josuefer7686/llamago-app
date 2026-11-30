'use client';

import { useEffect, useState } from 'react';
import { placeToDestination, type Place } from '@/lib/places';
import { RIBERALTA_DESTINATIONS, type DestinationOption } from '@/services/mockData';

const fold = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const FRESH_MS = 60_000;

let cache: DestinationOption[] | null = null;
let cachedAt = 0;
let inflight: Promise<DestinationOption[]> | null = null;
const subs = new Set<(l: DestinationOption[]) => void>();

/**
 * Lista para buscar y dibujar: lugares de /admin (con sus "otros nombres") + la lista fija.
 * Si un lugar de /admin se llama igual que uno de la lista fija, gana el de /admin (trae sus otros nombres).
 */
function merge(places: DestinationOption[]): DestinationOption[] {
  const seen = new Set(places.map((d) => fold(d.name)));
  return [...places, ...RIBERALTA_DESTINATIONS.filter((d) => !seen.has(fold(d.name)))];
}

function load(): Promise<DestinationOption[]> {
  inflight ??= fetch('/api/places', { cache: 'no-store' })
    .then((r) => r.json())
    .then((j) => {
      cache = merge(((j?.places || []) as Place[]).map(placeToDestination));
      cachedAt = Date.now();
      subs.forEach((f) => f(cache!));
      return cache;
    })
    .catch(() => cache || merge([]))
    .finally(() => { inflight = null; });
  return inflight;
}

/** Vuelve a pedir la lista si ya pasó 1 minuto (al abrir el buscador o volver a la app). */
export function refreshPlaces() {
  if (!inflight && Date.now() - cachedAt > FRESH_MS) void load();
}

if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshPlaces(); });
}

/** Lugares para los buscadores y el mapa (incluye la lista fija). Se mantienen frescos solos. */
export function usePlaces(): DestinationOption[] {
  const [list, setList] = useState<DestinationOption[]>(cache || merge([]));
  useEffect(() => {
    subs.add(setList);
    if (!cache || Date.now() - cachedAt > FRESH_MS) void load();
    return () => { subs.delete(setList); };
  }, []);
  return list;
}
