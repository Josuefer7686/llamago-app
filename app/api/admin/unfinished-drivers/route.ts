import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { isAdminRequest } from '@/lib/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Conductores que eligieron "Soy conductor" pero NUNCA enviaron su verificación
 * (no existe `driver_verifications/{uid}`). Por eso no salen en la lista de solicitudes.
 * Solo lectura.
 */
export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });

  const [users, verifs] = await Promise.all([
    db.collection('users').where('role', '==', 'DRIVER').get(),
    db.collection('driver_verifications').select().get(),
  ]);
  const sent = new Set(verifs.docs.map((d) => d.id));
  const items = users.docs
    .filter((d) => !sent.has(d.id))
    .map((d) => {
      const u = d.data();
      const c = u.createdAt;
      const createdAtMs = typeof c?.toMillis === 'function' ? c.toMillis() : typeof c === 'number' ? c : 0;
      return { id: d.id, name: String(u.name || 'Sin nombre'), phone: String(u.phone || ''), createdAtMs };
    })
    .sort((a, b) => a.createdAtMs - b.createdAtMs);
  return NextResponse.json({ ok: true, items, totalDrivers: users.size });
}
