import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyCaller } from '@/lib/safety';
import { hotspotsNow } from '@/lib/hotspotsServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Zonas calientes para el mapa del conductor (requiere sesión). */
export async function GET(req: NextRequest) {
  const uid = await verifyCaller(req);
  if (!uid) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false }, { status: 503 });
  const kind = req.nextUrl.searchParams.get('kind') === 'delivery' ? 'delivery' : 'ride';
  try {
    return NextResponse.json({ ok: true, ...(await hotspotsNow(db, kind, req.nextUrl.searchParams.get('region') === 'SANTA_CRUZ' ? 'SANTA_CRUZ' : 'RIBERALTA')) }, { headers: { 'Cache-Control': 'private, max-age=300' } });
  } catch (e) {
    console.warn('hotspots', e);
    return NextResponse.json({ ok: false, hotspots: [] }, { status: 500 });
  }
}
