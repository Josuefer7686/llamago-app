import 'server-only';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { distanceKm } from './delivery';
import { readFares } from './faresServer';

/**
 * MULTA POR CANCELAR TARDE (lo decide SOLO el servidor, leyendo el viaje y la ubicación real del conductor).
 *
 * Se multa cuando el PASAJERO cancela un viaje que ya tenía conductor, antes de empezar, y además:
 *   - pasaron más de `graceSec` segundos desde que el conductor aceptó, y
 *   - el conductor ya avanzó `minMoveKm` km desde donde aceptó, o ya llegó donde el pasajero.
 *
 * Qué pasa con el dinero (todo en la billetera de la app, nadie paga con tarjeta):
 *   1. El conductor perjudicado recibe la multa en su billetera AL MOMENTO.
 *   2. El pasajero queda con `users.cancelDebt` y la paga sumada al precio de su PRÓXIMO viaje.
 *   3. Al terminar ese próximo viaje (`settleCancelDebt`), como el conductor de ese viaje cobró esos Bs
 *      en efectivo, se le descuentan de su billetera para devolverlos: LlamaGO no pone plata de su bolsillo.
 */

const ARRIVED_KM = 0.15;
/** Un pasajero no acumula más de este número de multas pendientes. */
const MAX_PENDING_FINES = 3;

export interface FineResult { fined: boolean; amount: number }

export async function applyCancelFine(db: Firestore, rideId: string, ride: any): Promise<FineResult> {
  const none = { fined: false, amount: 0 };
  const cfg = (await readFares()).cancel;
  if (!cfg.enabled || !(cfg.fee > 0)) return none;
  if (!ride?.driverId || !ride?.passengerId || !ride?.acceptedAtMs) return none;
  if (ride.completedAtMs || ride.tripStartedAtMs || ride.fineChecked) return none;
  if (Date.now() - Number(ride.acceptedAtMs) < cfg.graceSec * 1000) return none;

  // ¿El conductor de verdad iba en camino? Se mide con su ubicación real, no con lo que diga el teléfono del pasajero.
  const driverDoc = (await db.collection('online_drivers').doc(String(ride.driverId)).get()).data();
  const now = driverDoc?.currentLocation;
  if (!now || !Number.isFinite(now.lat) || !Number.isFinite(now.lng)) return none;
  const start = ride.driverStart;
  const pickup = ride.pickup;
  const moved = start && Number.isFinite(start.lat) ? distanceKm(start, now) : 0;
  const arrived = pickup && Number.isFinite(pickup.lat) ? distanceKm(now, pickup) <= ARRIVED_KM : false;
  if (moved < cfg.minMoveKm && !arrived) return none;

  const rideRef = db.collection('rides').doc(rideId);
  const passRef = db.collection('users').doc(String(ride.passengerId));
  const drvRef = db.collection('users').doc(String(ride.driverId));
  let amount = 0;
  await db.runTransaction(async (tx) => {
    const [r, p] = await Promise.all([tx.get(rideRef), tx.get(passRef)]);
    if (!r.exists || r.data()?.fineChecked) return;
    const owed = Number(p.data()?.cancelDebt?.amount || 0);
    const room = cfg.fee * MAX_PENDING_FINES - owed;
    amount = Math.max(0, Math.min(cfg.fee, room));
    tx.update(rideRef, { fineChecked: true, fineAmount: amount });
    if (amount <= 0) return;
    tx.set(passRef, { cancelDebt: { amount: owed + amount, lastRideId: rideId, lastDriverId: String(ride.driverId), atMs: Date.now() } }, { merge: true });
    tx.set(drvRef, { walletBalance: FieldValue.increment(amount) }, { merge: true });
  });
  return { fined: amount > 0, amount };
}

/**
 * Al terminar un viaje en el que el pasajero pagó una multa pendiente: se le quita la deuda
 * y al conductor de ESTE viaje (que la cobró en efectivo) se le descuenta de la billetera para devolverla.
 * Una sola vez por viaje (`debtSettled`).
 */
export async function settleCancelDebt(db: Firestore, rideId: string, ride: any): Promise<number> {
  const charged = Number(ride?.cancelDebtAmount || 0);
  if (!(charged > 0) || ride?.debtSettled || ride?.status !== 'COMPLETED' || !ride?.driverId || !ride?.passengerId) return 0;
  const rideRef = db.collection('rides').doc(rideId);
  const passRef = db.collection('users').doc(String(ride.passengerId));
  const drvRef = db.collection('users').doc(String(ride.driverId));
  let paid = 0;
  await db.runTransaction(async (tx) => {
    const [r, p, d] = await Promise.all([tx.get(rideRef), tx.get(passRef), tx.get(drvRef)]);
    if (!r.exists || r.data()?.debtSettled) return;
    const owed = Number(p.data()?.cancelDebt?.amount || 0);
    paid = Math.max(0, Math.min(charged, owed));
    tx.update(rideRef, { debtSettled: true, debtPaid: paid });
    if (paid <= 0) return;
    const left = Math.round((owed - paid) * 100) / 100;
    tx.set(passRef, { cancelDebt: left > 0 ? { ...p.data()?.cancelDebt, amount: left } : FieldValue.delete() }, { merge: true });
    // Sin pasarse de cero: si el conductor tenía poco saldo, LlamaGO absorbe la diferencia.
    const bal = Number(d.data()?.walletBalance || 0);
    tx.set(drvRef, { walletBalance: Math.max(0, Math.round((bal - paid) * 100) / 100) }, { merge: true });
  });
  return paid;
}
