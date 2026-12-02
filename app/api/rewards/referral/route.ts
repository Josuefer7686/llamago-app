import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyCaller } from '@/lib/safety';
import { claimReferral } from '@/lib/rewardsServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Un pasajero nuevo que entró por el link de un conductor queda registrado como su invitado. */
export async function POST(req: NextRequest) {
  const uid = await verifyCaller(req);
  if (!uid) return NextResponse.json({ ok: false, error: 'Inicia sesión de nuevo.' }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Servicio no disponible.' }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  const res = await claimReferral(db, uid, String(body?.ref || ''));
  return NextResponse.json(res, { status: res.ok ? 200 : 400 });
}
