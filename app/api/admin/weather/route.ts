import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { isAdminRequest } from '@/lib/adminAuth';
import { FORCE_HOURS, WEATHER_DOC, type WeatherMode } from '@/lib/surge';
import { readWeatherMode } from '@/lib/weatherServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  return NextResponse.json({ ok: true, ...(await readWeatherMode()) });
}

/** Fija el modo: 'rain' / 'dry' / 'auto' o enciende/apaga `christmasMode`. */
export async function POST(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  if (typeof body?.christmasMode === 'boolean') {
    await db.doc(WEATHER_DOC).set({ christmasMode: body.christmasMode, updatedAtMs: Date.now() }, { merge: true });
    return NextResponse.json({ ok: true, ...(await readWeatherMode()) });
  }
  const mode = body?.mode as WeatherMode;
  if (!['auto', 'rain', 'dry'].includes(mode)) return NextResponse.json({ ok: false, error: 'Modo no válido' }, { status: 400 });
  const untilMs = mode === 'auto' ? null : Date.now() + FORCE_HOURS * 3600_000;
  await db.doc(WEATHER_DOC).set({ mode, untilMs, updatedAtMs: Date.now() }, { merge: true });
  return NextResponse.json({ ok: true, ...(await readWeatherMode()) });
}
