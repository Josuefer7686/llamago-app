import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyCaller } from '@/lib/safety';
import { hourKey } from '@/lib/boliviaTime';

export const runtime = 'nodejs';

/**
 * Latido de "estoy en la app" (cada ~60 s mientras la pantalla está visible).
 * Sirve para que el panel muestre cuántos pasajeros/conductores hay en línea y a qué horas.
 * Solo servidor: `presence` y `presence_hours` no son legibles desde los teléfonos.
 */
export async function POST(req: NextRequest) {
  const uid = await verifyCaller(req);
  if (!uid) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false }, { status: 503 });
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false }, { status: 400 }); }
  const role = body?.role === 'DRIVER' ? 'DRIVER' : 'PASSENGER';
  const region = body?.region === 'SANTA_CRUZ' ? 'SANTA_CRUZ' : 'RIBERALTA';
  const now = Date.now();
  const ref = db.collection('presence').doc(uid);
  const prev = (await ref.get()).data();
  // Ubicación (solo la ve el dueño en /admin → Mapa en vivo); sin GPS se guarda sin ella
  const lat = Number(body?.lat), lng = Number(body?.lng);
  const hasLoc = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  await ref.set(hasLoc ? { role, region, at: now, lat, lng } : { role, region, at: now });
  // Una marca por persona y por hora (solo cuando cambia la hora: pocas escrituras)
  if (!prev || hourKey(Number(prev.at) || 0) !== hourKey(now)) {
    await db.collection('presence_hours').doc(hourKey(now)).set(
      { ms: now, [`${role === 'DRIVER' ? 'd' : 'p'}_${region}`]: { [uid]: true } },
      { merge: true },
    );
  }
  return NextResponse.json({ ok: true });
}
