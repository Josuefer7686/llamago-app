import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { isAdminRequest } from '@/lib/adminAuth';
import { DEFAULT_FARES, FARES_DOC, mergeFares } from '@/lib/fares';
import { clearFaresCache, readFares } from '@/lib/faresServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  return NextResponse.json({ ok: true, config: await readFares(true), defaults: DEFAULT_FARES });
}

/** Guarda las tarifas (cada número se limpia con mergeFares) o vuelve a las de fábrica con `reset`. */
export async function POST(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  const cfg = body?.reset ? DEFAULT_FARES : mergeFares(body?.config);
  await db.doc(FARES_DOC).set({ ...cfg, updatedAtMs: Date.now() });
  clearFaresCache();
  return NextResponse.json({ ok: true, config: cfg });
}
