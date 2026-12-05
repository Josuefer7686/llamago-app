import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyCaller } from '@/lib/safety';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Avisos únicos para una persona (los crea el equipo, solo servidor): `user_notices/{id}`.
 * Tipo RATE_DRIVER: recuadro para calificar a un conductor con estrellas y comentario.
 */
export async function GET(req: NextRequest) {
  const uid = await verifyCaller(req);
  if (!uid) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false }, { status: 503 });
  const snap = await db.collection('user_notices').where('uid', '==', uid).get();
  const notices = snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as any) }))
    .filter((n) => n.status === 'PENDING')
    .sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0))
    .slice(0, 1)
    .map((n) => ({ id: n.id, kind: n.kind, title: n.title, text: n.text, driverName: n.driverName || '', rideId: n.rideId || '' }));
  return NextResponse.json({ ok: true, notices });
}

export async function POST(req: NextRequest) {
  const uid = await verifyCaller(req);
  if (!uid) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false }, { status: 503 });
  const b = await req.json().catch(() => ({}));
  const ref = db.collection('user_notices').doc(String(b.id || '').slice(0, 80));
  const n = (await ref.get()).data();
  if (!n || n.uid !== uid) return NextResponse.json({ ok: false, error: 'Aviso no encontrado.' }, { status: 404 });
  if (n.status !== 'PENDING') return NextResponse.json({ ok: true });

  if (b.action === 'dismiss') {
    await ref.update({ status: 'DISMISSED', doneAtMs: Date.now() });
    return NextResponse.json({ ok: true });
  }

  if (b.action === 'rate' && n.kind === 'RATE_DRIVER') {
    const stars = Math.round(Number(b.rating));
    if (!(stars >= 1 && stars <= 5)) return NextResponse.json({ ok: false, error: 'Elige de 1 a 5 estrellas.' }, { status: 400 });
    const comment = String(b.comment || '').trim().slice(0, 200);
    const driverId = String(n.driverId);
    const rideId = String(n.rideId || '');
    const boxRef = db.collection('driver_boxes').doc(driverId);
    let avg = stars; let count = 1;
    await db.runTransaction(async (tx) => {
      const box = (await tx.get(boxRef)).data() || {};
      count = Number(box.ratingsCount || 0) + 1;
      const sum = Number(box.ratingsSum || 0) + stars;
      avg = Number((sum / count).toFixed(2));
      const trips = Array.isArray(box.trips) ? box.trips.map((t: any) => (t?.id === rideId ? { ...t, rating: stars, ...(comment ? { comment } : {}) } : t)) : [];
      tx.set(boxRef, { ratingsCount: count, ratingsSum: sum, rating: avg, trips }, { merge: true });
      tx.set(ref, { status: 'DONE', doneAtMs: Date.now(), rating: stars, comment }, { merge: true });
    });
    await Promise.allSettled([
      db.collection('users').doc(driverId).set({ rating: avg, ratingsCount: count }, { merge: true }),
      db.collection('online_drivers').doc(driverId).update({ rating: avg }),
      rideId ? db.collection('trips_history').doc(rideId).set({ rating: stars, comment, ratedAtMs: Date.now() }, { merge: true }) : Promise.resolve(),
    ]);
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ ok: false, error: 'Acción no válida.' }, { status: 400 });
}
