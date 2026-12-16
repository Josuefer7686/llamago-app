import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyCaller } from '@/lib/safety';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ONLINE_MS = 3 * 60 * 1000;
/** ~110 m: el conductor ve la zona, no la casa exacta del pasajero. */
const blur = (n: number) => Math.round(n * 1000) / 1000;
/** Un solo cálculo cada 45 s por ciudad, compartido por todos los conductores (ahorra CPU y lecturas). */
const cache = new Map<string, { at: number; data: { count: number; points: { lat: number; lng: number }[] } }>();
/** Caché breve de rol DRIVER por uid (5 min) para no leer users/{uid} en cada sondeo. */
const driverRoleCache = new Map<string, { at: number; isDriver: boolean }>();

/** Para conductores: cuántos pasajeros tienen la app abierta ahora y en qué zona (sin nombres). */
export async function GET(req: NextRequest) {
  const uid = await verifyCaller(req);
  if (!uid) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false }, { status: 503 });
  const roleHit = driverRoleCache.get(uid);
  let isDriver = roleHit && Date.now() - roleHit.at < 5 * 60 * 1000 ? roleHit.isDriver : null;
  if (isDriver === null) {
    const me = (await db.collection('users').doc(uid).get()).data();
    isDriver = me?.role === 'DRIVER';
    driverRoleCache.set(uid, { at: Date.now(), isDriver });
  }
  if (!isDriver) return NextResponse.json({ ok: false }, { status: 403 });
  const region = req.nextUrl.searchParams.get('region') === 'SANTA_CRUZ' ? 'SANTA_CRUZ' : 'RIBERALTA';
  const hit = cache.get(region);
  if (hit && Date.now() - hit.at < 45_000) {
    return NextResponse.json({ ok: true, ...hit.data }, { headers: { 'Cache-Control': 'private, max-age=30' } });
  }
  const snap = await db.collection('presence').where('at', '>=', Date.now() - ONLINE_MS).get();
  let count = 0;
  const points: { lat: number; lng: number }[] = [];
  snap.forEach((d) => {
    const x = d.data();
    if (x.role === 'DRIVER' || (x.region || 'RIBERALTA') !== region) return;
    count++;
    if (Number.isFinite(x.lat) && Number.isFinite(x.lng) && points.length < 100) points.push({ lat: blur(x.lat), lng: blur(x.lng) });
  });
  cache.set(region, { at: Date.now(), data: { count, points } });
  return NextResponse.json({ ok: true, count, points }, { headers: { 'Cache-Control': 'private, max-age=30' } });
}
