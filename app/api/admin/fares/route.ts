import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { isAdminRequest } from '@/lib/adminAuth';
import { DEFAULT_FARES_BY_REGION, faresDoc, mergeFares } from '@/lib/fares';
import type { RegionId } from '@/lib/regions';

const regionOf = (v: unknown): RegionId => (v === 'SANTA_CRUZ' ? 'SANTA_CRUZ' : 'RIBERALTA');
import { clearFaresCache, readFares } from '@/lib/faresServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const region = regionOf(req.nextUrl.searchParams.get('region'));
  return NextResponse.json({ ok: true, region, config: await readFares(true, region), defaults: DEFAULT_FARES_BY_REGION[region] });
}

/** Guarda las tarifas (cada número se limpia con mergeFares) o vuelve a las de fábrica con `reset`. */
export async function POST(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  const region = regionOf(body?.region);
  const cfg = body?.reset ? DEFAULT_FARES_BY_REGION[region] : mergeFares(body?.config, region);
  await db.doc(faresDoc(region)).set({ ...cfg, updatedAtMs: Date.now() });
  clearFaresCache();
  return NextResponse.json({ ok: true, config: cfg });
}
