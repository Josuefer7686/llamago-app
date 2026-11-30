'use client';

import { useEffect, useState } from 'react';
import { placeToDestination, type Place } from '@/lib/places';
import { RIBERALTA_DESTINATIONS, type DestinationOption } from '@/services/mockData';

let cache: DestinationOption[] | null = null;
let inflight: Promise<DestinationOption[]> | null = null;

const fold = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Lugares de /admin → Lugares (incluye los ~600 de OpenStreetMap y Overture). Sin repetir la lista fija. */
async function fetchAll(): Promise<DestinationOption[]> {
  const j = await fetch('/api/places').then((r) => r.json());
  const list = ((j?.places || []) as Place[]).map(placeToDestination);
  const known = new Set(RIBERALTA_DESTINATIONS.map((d) => fold(d.name)));
  return list.filter((d) => d.rank === 0 || !known.has(fold(d.name)));
}

const load = () =>
  (inflight ??= fetchAll()
    .then((l) => (cache = l))
    .catch(() => [] as DestinationOption[])
    .finally(() => { inflight = null; }));

/** Lugares para los buscadores y el mapa. Se cargan una vez por sesión. */
export function usePlaces(): DestinationOption[] {
  const [list, setList] = useState<DestinationOption[]>(cache || []);
  useEffect(() => {
    if (cache) return;
    let alive = true;
    void load().then((l) => { if (alive) setList(l); });
    return () => { alive = false; };
  }, []);
  return list;
}
