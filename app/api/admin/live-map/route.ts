import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { isAdminRequest } from '@/lib/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ONLINE_MS = 3 * 60 * 1000;

/**
 * Mapa en vivo (solo lectura): quién tiene la app abierta ahora (últimos 3 min), con nombre y ubicación.
 * Conductores: usa su GPS de `online_drivers` si está conectado (más fresco) y si no el del latido.
 */
export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });
  const now = Date.now();

  const [pres, drivers] = await Promise.all([
    db.collection('presence').where('at', '>=', now - ONLINE_MS).get(),
    db.collection('online_drivers').get(),
  ]);
  const working = new Map<string, { lat: number; lng: number; vehicle: string }>();
  drivers.forEach((d) => {
    const x = d.data();
    const last = typeof x.lastActive?.toMillis === 'function' ? x.lastActive.toMillis() : 0;
    const loc = x.currentLocation;
    if (last && now - last <= ONLINE_MS && loc && Number.isFinite(loc.lat)) working.set(d.id, { lat: loc.lat, lng: loc.lng, vehicle: x.vehicleType || '' });
  });

  const rows = pres.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
  const users = rows.length ? await db.getAll(...rows.map((r) => db.collection('users').doc(r.id))) : [];
  const people = rows.map((r, i) => {
    const u: any = users[i]?.data() || {};
    const w = working.get(r.id);
    const lat = w?.lat ?? (Number.isFinite(r.lat) ? r.lat : null);
    const lng = w?.lng ?? (Number.isFinite(r.lng) ? r.lng : null);
    return {
      id: r.id, role: r.role === 'DRIVER' ? 'DRIVER' : 'PASSENGER', region: r.region || 'RIBERALTA',
      name: u.name || 'Sin nombre', phone: u.phone || '', vehicle: w?.vehicle || u.vehicleType || '',
      working: !!w, lat, lng, at: Number(r.at) || 0,
    };
  });
  return NextResponse.json({ ok: true, at: now, people });
}
