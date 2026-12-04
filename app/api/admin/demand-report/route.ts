import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { isAdminRequest } from '@/lib/adminAuth';
import { regionAt } from '@/lib/regions';
import { hourOfDay } from '@/lib/boliviaTime';
import { withPush } from '@/lib/adminMessaging';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DAY = 86_400_000;
const cell = (n: number) => Math.round(n / 0.003) * 0.003; // ~330 m

/**
 * Análisis de pedidos: cuántos pidieron, a qué hora, de dónde a dónde y cuántos se quedaron sin conductor
 * (con quiénes son, para escribirles). Solo lectura.
 */
export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });
  const sp = req.nextUrl.searchParams;
  const region = sp.get('region') === 'SANTA_CRUZ' ? 'SANTA_CRUZ' : 'RIBERALTA';
  const days = Math.max(1, Math.min(60, Number(sp.get('days')) || 14));
  const hideQuick = sp.get('hideQuick') !== '0';
  const now = Date.now();

  const snap = await db.collection('rides').where('createdAtMs', '>=', now - days * DAY).get();
  const all = snap.docs.map((d) => ({ id: d.id, ...d.data() } as any))
    .filter((r) => (r.pickup && Number.isFinite(r.pickup.lat) ? regionAt(r.pickup.lat, r.pickup.lng) : 'RIBERALTA') === region);

  const waitS = (r: any) => (r.cancelledAtMs && r.createdAtMs ? (r.cancelledAtMs - r.createdAtMs) / 1000 : null);
  // Cancelados en menos de 10 s: casi siempre pruebas o toques por error
  const quick = all.filter((r) => r.status === 'CANCELLED' && !r.driverId && (waitS(r) ?? 99) < 10);
  const rides = hideQuick ? all.filter((r) => !quick.includes(r)) : all;

  const served = new Set(rides.filter((r) => r.status === 'COMPLETED').map((r) => r.passengerId));
  const unserved = rides.filter((r) => r.status !== 'COMPLETED' && !r.driverId && r.status !== 'IN_PROGRESS');

  const byHour = Array.from({ length: 24 }, (_, h) => ({ h, requests: 0, unserved: 0 }));
  const services: Record<string, number> = {};
  const dests: Record<string, number> = {};
  const zones: Record<string, { lat: number; lng: number; n: number }> = {};
  for (const r of rides) {
    const t = Number(r.createdAtMs) || 0;
    const h = hourOfDay(t);
    byHour[h].requests++;
    if (unserved.includes(r)) byHour[h].unserved++;
    services[r.serviceType || '?'] = (services[r.serviceType || '?'] || 0) + 1;
    const dn = r.destination?.isCustom || /acordar/i.test(r.destination?.name || '') ? 'Destino a acordar / escrito' : r.destination?.name || '?';
    dests[dn] = (dests[dn] || 0) + 1;
    if (r.pickup && Number.isFinite(r.pickup.lat)) {
      const k = `${cell(r.pickup.lat).toFixed(3)},${cell(r.pickup.lng).toFixed(3)}`;
      (zones[k] ||= { lat: cell(r.pickup.lat), lng: cell(r.pickup.lng), n: 0 }).n++;
    }
  }
  const top = (o: Record<string, number>, n: number) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([name, count]) => ({ name, count }));

  // Quiénes se quedaron sin viaje (y no consiguieron otro después)
  const byPassenger = new Map<string, { id: string; count: number; last: number; lastDest: string }>();
  for (const r of unserved) {
    if (!r.passengerId || served.has(r.passengerId)) continue;
    const p = byPassenger.get(r.passengerId) || { id: r.passengerId, count: 0, last: 0, lastDest: '' };
    p.count++;
    if ((Number(r.createdAtMs) || 0) >= p.last) { p.last = Number(r.createdAtMs) || 0; p.lastDest = r.destination?.name || ''; }
    byPassenger.set(r.passengerId, p);
  }
  const ids = [...byPassenger.keys()];
  const users = ids.length ? await db.getAll(...ids.map((u) => db.collection('users').doc(u))) : [];
  const pushIds = new Set(await withPush(db, ids));
  const passengers = users.map((u) => {
    const p = byPassenger.get(u.id)!;
    const x = u.data() || {};
    return { ...p, name: String(x.name || 'Sin nombre'), phone: String(x.phone || ''), hasPush: pushIds.has(u.id) };
  }).sort((a, b) => b.last - a.last);

  const peak = [...byHour].sort((a, b) => b.requests - a.requests).filter((x) => x.requests > 0).slice(0, 3).map((x) => x.h).sort((a, b) => a - b);

  return NextResponse.json({
    ok: true, region, days, hideQuick,
    total: rides.length, unservedCount: unserved.length, quickHidden: hideQuick ? quick.length : 0,
    uniquePassengers: new Set(rides.map((r) => r.passengerId)).size,
    waitMedianS: (() => { const w = unserved.map(waitS).filter((x): x is number => x != null).sort((a, b) => a - b); return w.length ? Math.round(w[Math.floor(w.length / 2)]) : null; })(),
    byHour, services, peak,
    topDestinations: top(dests, 8),
    topZones: Object.values(zones).sort((a, b) => b.n - a.n).slice(0, 6),
    passengers,
  });
}
