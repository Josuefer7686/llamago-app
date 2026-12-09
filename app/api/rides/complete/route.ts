import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyCaller } from '@/lib/safety';

export const runtime = 'nodejs';

/** Completa y contabiliza el viaje en una sola transacción, incluso ante reintentos. */
export async function POST(req: NextRequest) {
  const uid = await verifyCaller(req);
  const db = getAdminDb();
  if (!uid || !db) return NextResponse.json({ error: 'Sesión no disponible.' }, { status: uid ? 503 : 401 });
  const body = await req.json().catch(() => ({}));
  const id = String(body.rideId || '');
  if (!id || id.includes('/')) return NextResponse.json({ error: 'Viaje inválido.' }, { status: 400 });
  try {
    const result = await db.runTransaction(async tx => {
      const rideRef = db.collection('rides').doc(id);
      const boxRef = db.collection('driver_boxes').doc(uid);
      const userRef = db.collection('users').doc(uid);
      const historyRef = db.collection('trips_history').doc(id);
      const [rideSnap, boxSnap, userSnap, historySnap] = await Promise.all([tx.get(rideRef), tx.get(boxRef), tx.get(userRef), tx.get(historyRef)]);
      const ride = rideSnap.data(), user = userSnap.data(), box = boxSnap.data() || {};
      if (!ride || ride.driverId !== uid || !user) throw new Error('No se encontró tu viaje.');
      if (ride.status === 'COMPLETED') return { price: Number(ride.price || 0), alreadyCompleted: true };
      if (ride.status !== 'TRIP_STARTED') throw new Error('El viaje ya no está en curso.');
      const price = Number(ride.price);
      if (!Number.isFinite(price) || price < 0) throw new Error('El precio del viaje no es válido.');
      const now = Date.now();
      const bo = new Date(now - 4 * 3600000);
      const isoDate = bo.toISOString().slice(0, 10), time = bo.toISOString().slice(11, 16);
      const pickup = String(ride.pickup?.name || 'Punto de recojo');
      const destination = String(ride.destination?.name || 'Destino');
      const entry = { id, date: 'Hoy', time, isoDate, pickup, destination, price, passengerName: ride.passengerName || '', passengerId: ride.passengerId, passengerPhone: ride.passengerPhone || '', status: 'COMPLETED', completedAtMs: now };
      const trips: Record<string, unknown>[] = Array.isArray(box.trips) ? box.trips : [];
      const alreadyRecorded = trips.some(t => t.id === id) || historySnap.exists;
      if (!trips.some(t => t.id === id)) trips.unshift(entry);
      const sum = (items: Record<string, unknown>[]) => items.reduce((s, t) => s + (Number(t.price) || 0), 0);
      const userUpdate: Record<string, unknown> = { trips: trips.length };
      if (!alreadyRecorded) {
        const free = Number(user.freeTripsRemaining || 0), balance = Number(user.walletBalance || 0);
        if (free > 0) userUpdate.freeTripsRemaining = free - 1;
        else if (balance >= 1) userUpdate.walletBalance = Math.round((balance - 1) * 100) / 100;
      }
      tx.update(rideRef, { status: 'COMPLETED', completedAtMs: now, completedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      tx.set(historyRef, { ...entry, driverId: uid, driverName: ride.driverName || user.name || '', completedAt: FieldValue.serverTimestamp() }, { merge: true });
      tx.set(boxRef, { driverId: uid, driverName: ride.driverName || user.name || '', driverPhone: ride.driverPhone || '', vehicleType: ride.vehicleType || '', motorcycle: ride.motorcycle || '', plate: ride.plate || '', trips, totalTrips: trips.length, totalIncome: sum(trips), todayIncome: sum(trips.filter(t => t.isoDate === isoDate)), todayDate: isoDate, updatedAtMs: now, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      tx.update(userRef, userUpdate);
      tx.delete(db.collection('active_requests').doc(id));
      return { price, alreadyCompleted: false };
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'No se pudo finalizar el viaje.' }, { status: 409 });
  }
}
