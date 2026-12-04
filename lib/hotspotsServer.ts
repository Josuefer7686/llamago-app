import { regionAt, type RegionId } from './regions';
import 'server-only';
import type { Firestore } from 'firebase-admin/firestore';
import { computeHotspots, demandByHour, type DemandPoint, type Hotspot } from './hotspots';
import { distanceKm } from './delivery';
import { PLACES_DOC, type Place } from './places';
import { RIBERALTA_DESTINATIONS } from '@/services/mockData';

const DAY = 86_400_000;
const MIN_POINTS = 15;

/** Pedidos de los últimos días: viajes (punto de recogida) y delivery (restaurante, donde espera el repartidor). */
export async function loadDemand(db: Firestore, days: number): Promise<DemandPoint[]> {
  const since = Date.now() - days * DAY;
  const [rides, orders] = await Promise.all([
    db.collection('rides').where('createdAtMs', '>=', since).select('pickup', 'createdAtMs').limit(5000).get(),
    db.collection('delivery_orders').where('createdAtMs', '>=', since).select('restaurantLoc', 'createdAtMs').limit(5000).get(),
  ]);
  const out: DemandPoint[] = [];
  for (const d of rides.docs) { const x = d.data(); if (x.pickup?.lat) out.push({ lat: x.pickup.lat, lng: x.pickup.lng, ms: x.createdAtMs, kind: 'ride' }); }
  for (const d of orders.docs) { const x = d.data(); if (x.restaurantLoc?.lat) out.push({ lat: x.restaurantLoc.lat, lng: x.restaurantLoc.lng, ms: x.createdAtMs, kind: 'delivery' }); }
  return out;
}

/** Lugares con nombre para poner "Cerca de Mercado Central". */
async function landmarks(db: Firestore) {
  const items = (((await db.doc(PLACES_DOC).get()).data()?.items as Place[]) || []).filter((p) => p.active !== false && (p.rank ?? 1) <= 1);
  return [...RIBERALTA_DESTINATIONS.map((d) => ({ name: d.name, lat: d.lat, lng: d.lng, prio: 0 })), ...items.map((p) => ({ name: p.name, lat: p.lat, lng: p.lng, prio: 1 }))];
}

function nameFor(h: { lat: number; lng: number }, marks: { name: string; lat: number; lng: number; prio: number }[]) {
  let best: { name: string; d: number } | null = null;
  for (const m of marks) {
    const d = distanceKm(h, m) + m.prio * 0.08; // preferimos lugares muy conocidos de la lista fija
    if (d < 0.45 && (!best || d < best.d)) best = { name: m.name, d };
  }
  return best ? `Cerca de ${best.name}` : undefined;
}

/** Zonas típicas mientras todavía no hay suficientes pedidos para aprender de los datos. */
const TYPICAL = ['mercado-central', 'plaza-armas', 'terminal-buses', 'hospital-general', 'puerto-pila', 'aeropuerto'];
function suggested(): Hotspot[] {
  return TYPICAL.map((id, i) => RIBERALTA_DESTINATIONS.find((d) => d.id === id)).filter(Boolean).map((d, i) => ({
    id: `sug-${d!.id}`, lat: d!.lat, lng: d!.lng, heat: Math.max(30, 90 - i * 12), score: 0, total: 0, atThisHour: 0, name: d!.name, suggested: true,
  }));
}

const cache = new Map<string, { at: number; data: unknown }>();
const TTL = 10 * 60_000;

/** Para el conductor: las zonas más calientes AHORA (según su tipo de trabajo). */
export async function hotspotsNow(db: Firestore, kind: 'ride' | 'delivery', region: RegionId = 'RIBERALTA') {
  const key = `now:${region}:${kind}:${new Date().getUTCHours()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.data as { hotspots: Hotspot[]; learned: boolean; points: number };
  const all = await loadDemand(db, 45);
  const pts = all.filter((p) => p.kind === kind && regionAt(p.lat, p.lng) === region);
  let hotspots: Hotspot[];
  let learned = pts.length >= MIN_POINTS;
  if (learned) {
    const marks = region === 'RIBERALTA' ? await landmarks(db) : [];
    hotspots = computeHotspots(pts, Date.now(), { limit: 6 }).map((h) => ({ ...h, name: nameFor(h, marks) }));
  } else {
    hotspots = kind === 'ride' && region === 'RIBERALTA' ? suggested() : [];
    learned = false;
  }
  const data = { hotspots, learned, points: pts.length };
  cache.set(key, { at: Date.now(), data });
  return data;
}

/** Para el panel: análisis completo con filtros. */
export async function hotspotsReport(db: Firestore, days: number, hour: number | null, kind: 'all' | 'ride' | 'delivery') {
  const all = await loadDemand(db, days);
  const pts = kind === 'all' ? all : all.filter((p) => p.kind === kind);
  const marks = await landmarks(db);
  const hotspots = computeHotspots(pts, Date.now(), { hour, limit: 30 }).map((h) => ({ ...h, name: nameFor(h, marks) }));
  return {
    hotspots,
    byHour: demandByHour(pts),
    totals: { rides: all.filter((p) => p.kind === 'ride').length, delivery: all.filter((p) => p.kind === 'delivery').length },
    points: pts.length,
  };
}
