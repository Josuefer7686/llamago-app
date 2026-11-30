import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { isAdminRequest } from '@/lib/adminAuth';
import { hotspotsReport } from '@/lib/hotspotsServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false }, { status: 503 });
  const q = req.nextUrl.searchParams;
  const days = Math.min(120, Math.max(1, Number(q.get('days')) || 30));
  const h = q.get('hour');
  const hour = h === null || h === 'all' ? null : Math.min(23, Math.max(0, Number(h) || 0));
  const k = q.get('kind');
  const kind = k === 'ride' || k === 'delivery' ? k : 'all';
  try {
    return NextResponse.json({ ok: true, ...(await hotspotsReport(db, days, hour, kind)) });
  } catch (e) {
    console.warn('admin hotspots', e);
    return NextResponse.json({ ok: false, error: 'No se pudo calcular' }, { status: 500 });
  }
}
