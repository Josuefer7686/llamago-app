import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { isAdminRequest } from '@/lib/adminAuth';
import { regionAt } from '@/lib/regions';
import { hourOfDay, startOfBoliviaDay } from '@/lib/boliviaTime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ONLINE_MS = 3 * 60 * 1000;
const DAY = 86_400_000;

/**
 * "Pulso" para el panel: pasajeros y conductores en línea AHORA, pedidos esperando conductor,
 * horas del día con más movimiento (últimos 7 días) y viajes terminados hoy. Solo lectura.
 */
export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });
  const region = req.nextUrl.searchParams.get('region') === 'SANTA_CRUZ' ? 'SANTA_CRUZ' : 'RIBERALTA';
  const now = Date.now();

  const [pres, onlineDrivers, hours, reqs, searching, done] = await Promise.all([
    db.collection('presence').where('at', '>=', now - ONLINE_MS).get(),
    db.collection('online_drivers').get(),
    db.collection('presence_hours').where('ms', '>=', now - 7 * DAY).get(),
    db.collection('rides').where('createdAtMs', '>=', now - 7 * DAY).select('createdAtMs', 'pickup').get(),
    db.collection('rides').where('status', '==', 'SEARCHING_DRIVER').get(),
    db.collection('rides').where('completedAtMs', '>=', startOfBoliviaDay(now)).get(),
  ]);

  const inRegion = (p: any) => (p && Number.isFinite(p.lat) ? regionAt(p.lat, p.lng) : 'RIBERALTA') === region;
  const driverIds = new Set<string>();
  const passengerIds = new Set<string>();
  pres.forEach((d) => {
    const x = d.data();
    if ((x.region || 'RIBERALTA') !== region) return;
    if (x.role === 'DRIVER') driverIds.add(d.id); else passengerIds.add(d.id);
  });
  onlineDrivers.forEach((d) => {
    const x = d.data();
    const last = typeof x.lastActive?.toMillis === 'function' ? x.lastActive.toMillis() : (Number(x.connectedAtMs) || 0);
    if (!last || now - last > ONLINE_MS) return;
    if (!inRegion(x.currentLocation)) return;
    driverIds.add(d.id);
    passengerIds.delete(d.id);
  });
  const passengersOnline = passengerIds.size;
  const driversOnline = driverIds.size;
  const searchingNow = searching.docs.filter((d) => {
    const x = d.data();
    return !x.driverId && now - (Number(x.createdAtMs) || 0) < 20 * 60 * 1000 && inRegion(x.pickup);
  }).length;

  // Horas del día (Bolivia): promedio de personas distintas por hora y de pedidos
  const passByHour = Array(24).fill(0), drvByHour = Array(24).fill(0), reqByHour = Array(24).fill(0);
  const days = new Set<string>();
  hours.forEach((d) => {
    const x = d.data();
    days.add(d.id.slice(0, 10));
    const h = Number(d.id.slice(11, 13));
    if (!(h >= 0 && h < 24)) return;
    passByHour[h] += Object.keys(x[`p_${region}`] || {}).length;
    drvByHour[h] += Object.keys(x[`d_${region}`] || {}).length;
  });
  reqs.forEach((d) => {
    const x = d.data();
    if (inRegion(x.pickup)) reqByHour[hourOfDay(Number(x.createdAtMs) || 0)]++;
  });
  const nDays = Math.max(1, days.size);
  const round1 = (n: number) => Math.round((n / nDays) * 10) / 10;
  const byHour = Array.from({ length: 24 }, (_, h) => ({ h, passengers: round1(passByHour[h]), drivers: round1(drvByHour[h]), requests: round1(reqByHour[h]) }));

  // Viajes de hoy, con el número de viaje de cada conductor
  const trips = done.docs
    .map((d) => ({ id: d.id, ...d.data() } as any))
    .filter((x) => x.status === 'COMPLETED' && inRegion(x.pickup))
    .sort((a, b) => a.completedAtMs - b.completedAtMs);
  const perDriver: Record<string, number> = {};
  const tripsToday = trips.map((x, i) => {
    perDriver[x.driverId] = (perDriver[x.driverId] || 0) + 1;
    return { id: x.id, n: i + 1, driverN: perDriver[x.driverId], driverName: x.driverName || '', passengerName: x.passengerName || '', price: Number(x.price) || 0, at: x.completedAtMs, service: x.serviceType || '' };
  });

  return NextResponse.json({
    ok: true, at: now, region, passengersOnline, driversOnline, searchingNow, daysObserved: days.size,
    byHour, tripsToday: tripsToday.slice(-30).reverse(), tripsTodayCount: tripsToday.length,
    incomeToday: tripsToday.reduce((a, t) => a + t.price, 0),
  });
}
