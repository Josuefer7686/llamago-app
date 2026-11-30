'use client';

import { useEffect, useState } from 'react';
import { osmToDestination, placeToDestination, type OsmPlace, type Place } from '@/lib/places';
import { RIBERALTA_DESTINATIONS, type DestinationOption } from '@/services/mockData';

let cache: DestinationOption[] | null = null;
let inflight: Promise<DestinationOption[]> | null = null;

const fold = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Junta: lugares del admin (primero), locales y calles de OpenStreetMap. Quita repetidos de la lista fija. */
async function fetchAll(): Promise<DestinationOption[]> {
  const [admin, osm] = await Promise.all([
    fetch('/api/places').then((r) => r.json()).then((j) => ((j?.places || []) as Place[]).map(placeToDestination)).catch(() => []),
    fetch('/places-osm.json').then((r) => r.json()).then((j) => ((j?.places || []) as OsmPlace[]).map(osmToDestination)).catch(() => []),
  ]);
  const known = new Set([...RIBERALTA_DESTINATIONS, ...admin].map((d) => fold(d.name)));
  return [...admin, ...osm.filter((d) => !known.has(fold(d.name)))];
}

const load = () =>
  (inflight ??= fetchAll()
    .then((l) => (cache = l))
    .catch(() => [] as DestinationOption[])
    .finally(() => { inflight = null; }));

/** Lugares extra para los buscadores (admin + mapa). Se cargan una vez por sesión. */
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
