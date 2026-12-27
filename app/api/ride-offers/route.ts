import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyCaller } from '@/lib/safety';
import { canServe, classAllows } from '@/lib/dispatch';
import { distanceKm } from '@/lib/delivery';
import { regionAt } from '@/lib/regions';
import { readFares } from '@/lib/faresServer';
import { pickupFee } from '@/lib/fares';
import { sendPush } from '@/lib/push';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const uid = await verifyCaller(req);
  const db = getAdminDb();
  if (!uid || !db) return NextResponse.json({ ok: false }, { status: uid ? 503 : 401 });
  const body = await req.json().catch(() => ({}));
  const rideId = String(body.rideId || '');
  const action = String(body.action || '');
  if (!rideId || rideId.includes('/')) return NextResponse.json({ ok: false }, { status: 400 });
  const rideRef = db.collection('rides').doc(rideId);
  try {
    if (action === 'cancel') {
      await db.runTransaction(async tx => {
        const driverRef = db.collection('online_drivers').doc(uid);
        const [snap, driverSnap] = await Promise.all([tx.get(rideRef), tx.get(driverRef)]);
        const ride = snap.data(), driver = driverSnap.data();
        if (ride?.status !== 'SEARCHING_DRIVER' && ride?.driverId === uid) throw new Error('El pasajero ya aceptó tu oferta.');
        if (ride?.status === 'SEARCHING_DRIVER' && ride.driverOffers?.[uid]) tx.update(rideRef, { [`driverOffers.${uid}`]: FieldValue.delete() });
        if (driver?.offeredRideId === rideId) tx.update(driverRef, { offeredRideId: FieldValue.delete() });
      });
      return NextResponse.json({ ok: true });
    }
    if (action === 'offer') {
      const driverRef = db.collection('online_drivers').doc(uid);
      const result = await db.runTransaction(async tx => {
        const [rideSnap, driverSnap] = await Promise.all([tx.get(rideRef), tx.get(driverRef)]);
        const ride = rideSnap.data(), driver = driverSnap.data();
        if (!ride || ride.status !== 'SEARCHING_DRIVER' || ride.driverId || !driver || ride.passengerId === uid) throw new Error('El viaje ya no está disponible.');
        if (driver.offeredRideId && driver.offeredRideId !== rideId) {
          const oldRide = (await tx.get(db.collection('rides').doc(driver.offeredRideId))).data();
          if (oldRide?.status === 'SEARCHING_DRIVER' && oldRide.driverOffers?.[uid]) throw new Error('Ya tienes una oferta pendiente.');
        }
        const [verification, vehicles, active] = await Promise.all([
          tx.get(db.collection('driver_verifications').doc(uid)),
          tx.get(db.collection('driver_vehicles').where('driverId', '==', uid)),
          tx.get(db.collection('rides').where('driverId', '==', uid)),
        ]);
        if (verification.data()?.status !== 'APPROVED' || !vehicles.docs.some(doc => doc.data().status === 'APPROVED')) throw new Error('Tu cuenta de conductor debe estar aprobada.');
        if (active.docs.some(doc => ['GOING_TO_PASSENGER', 'TRIP_STARTED'].includes(doc.data().status))) throw new Error('Ya tienes un viaje activo.');
        const selectedVehicle = vehicles.docs.find(doc => doc.data().status === 'APPROVED' && canServe(doc.data().type, ride.serviceType) && (driver.multiVehicleRequests === true || doc.data().type === driver.vehicleType));
        if (!selectedVehicle || (driver.multiVehicleRequests !== true && !canServe(driver.vehicleType, ride.serviceType)) || !classAllows(driver.autoClass, ride.tier)) throw new Error('Tu vehículo no corresponde a este viaje.');
        const loc = driver.currentLocation, pickup = ride.pickup;
        if (!loc || !pickup || !Number.isFinite(loc.lat) || !Number.isFinite(loc.lng) || regionAt(loc.lat, loc.lng) !== regionAt(pickup.lat, pickup.lng)) throw new Error('Actualiza tu ubicación para enviar una oferta.');
        const now = Date.now();
        if (!Number.isFinite(Number(ride.price)) || Number(ride.price) <= 0 || (ride.passengerAliveAtMs && now - Number(ride.passengerAliveAtMs) > 150000)) throw new Error('El viaje ya no está disponible.');
        const last = driver.lastActive?.toMillis?.() || Number(driver.connectedAtMs) || 0;
        if (now - last > 180000 || now - Number(ride.createdAtMs || now) > 480000) throw new Error('El viaje o tu conexión han caducado.');
        const previous = (ride.driverOffers || {})[uid];
        const requestedInc = Number(body.increment);
        const increment = Number.isFinite(requestedInc) && requestedInc >= 1
          ? Math.min(50, Math.round(requestedInc))
          : previous && previous.basePrice === Number(ride.price)
            ? Number(previous.increment || 0) + 1
            : 1;
        if (increment > 50) throw new Error('Alcanzaste el máximo de la oferta.');
        const km = Math.round(distanceKm(loc, pickup) * 13) / 10;
        const cfg = await readFares(false, regionAt(pickup.lat, pickup.lng) || 'RIBERALTA');
        const fee = pickupFee(km, cfg.pickup);
        const offer = { driverId: uid, name: String(driver.name || 'Conductor').slice(0, 80), vehicleType: selectedVehicle?.data().type || driver.vehicleType, vehicleModel: selectedVehicle?.data().model || driver.motorcycle || '', basePrice: Number(ride.price), increment, pickupFee: fee, total: Number(ride.price) + fee + increment, createdAtMs: now };
        tx.update(rideRef, {
          [`driverOffers.${uid}`]: offer,
          ...(ride.initialPrice == null ? { initialPrice: Number(ride.price) } : {}),
          priceHistory: FieldValue.arrayUnion({
            by: 'DRIVER',
            driverId: uid,
            driverName: offer.name,
            price: offer.total,
            atMs: now,
            label: `${offer.name} ofertó Bs ${offer.total} (+Bs ${increment})`,
          }),
        });
        tx.update(driverRef, { offeredRideId: rideId });
        return { offer, passengerId: ride.passengerId };
      });
      await sendPush([result.passengerId], { title: 'Un conductor quiere tu viaje', body: `${result.offer.name} quiere aceptar tu viaje por Bs ${result.offer.total} (+Bs ${result.offer.increment}).`, url: '/', tag: `offer-${rideId}`, urgent: true }).catch(() => 0);
      return NextResponse.json({ ok: true, offer: result.offer });
    }
    if (action === 'accept' || action === 'reject') {
      const driverId = String(body.driverId || '');
      if (!driverId || driverId.includes('/') || driverId.includes('.')) return NextResponse.json({ ok: false }, { status: 400 });
      const result = await db.runTransaction(async tx => {
        const [rideSnap, driverSnap] = await Promise.all([tx.get(rideRef), tx.get(db.collection('online_drivers').doc(driverId))]);
        const ride = rideSnap.data(), driver = driverSnap.data();
        if (!ride || ride.passengerId !== uid || ride.status !== 'SEARCHING_DRIVER' || ride.driverId) throw new Error('El viaje ya no está disponible.');
        const offer = (ride.driverOffers || {})[driverId];
        if (!offer || offer.createdAtMs !== Number(body.createdAtMs)) throw new Error('La oferta cambió o ya no está disponible.');
        if (action === 'reject') {
          tx.update(rideRef, {
            [`driverOffers.${driverId}`]: FieldValue.delete(),
            priceHistory: FieldValue.arrayUnion({
              by: 'PASSENGER',
              price: Number(ride.price),
              atMs: Date.now(),
              label: `Pasajero rechazó oferta de Bs ${offer.total}`,
            }),
          });
          if (driver?.offeredRideId === rideId) tx.update(driverSnap.ref, { offeredRideId: FieldValue.delete() });
          return { accepted: false };
        }
        if (!driver || driver.offeredRideId !== rideId || Date.now() - (driver.lastActive?.toMillis?.() || Number(driver.connectedAtMs) || 0) > 180000 || offer.basePrice !== Number(ride.price)) throw new Error('La oferta ya no está disponible.');
        const fields = { driverId, driverName: driver.name || 'Conductor', driverPhone: driver.phone || '', driverRating: driver.rating || 5, vehicleType: offer.vehicleType || driver.vehicleType || 'MOTOTAXI', motorcycle: offer.vehicleModel || driver.motorcycle || '', plate: !offer.vehicleType || offer.vehicleType === driver.vehicleType ? driver.plate || '' : '', driverStart: driver.currentLocation, pickupFee: offer.pickupFee, baseFare: offer.basePrice + offer.increment, price: offer.total, proposedPrice: offer.total, fareAgreed: true, status: 'GOING_TO_PASSENGER', acceptedAtMs: Date.now(), acceptedAt: FieldValue.serverTimestamp(), driverOffers: FieldValue.delete() };
        const [verification, vehicles, active] = await Promise.all([
          tx.get(db.collection('driver_verifications').doc(driverId)),
          tx.get(db.collection('driver_vehicles').where('driverId', '==', driverId)),
          tx.get(db.collection('rides').where('driverId', '==', driverId)),
        ]);
        if (verification.data()?.status !== 'APPROVED' || !vehicles.docs.some(doc => doc.data().status === 'APPROVED')) throw new Error('El conductor ya no está disponible.');
        if (!vehicles.docs.some(doc => doc.data().status === 'APPROVED' && doc.data().type === fields.vehicleType && canServe(doc.data().type, ride.serviceType))) throw new Error('El vehículo ya no está disponible.');
        if (Date.now() - Number(offer.createdAtMs) > 180000 || Date.now() - Number(ride.createdAtMs || Date.now()) > 480000) throw new Error('La oferta caducó.');
        if (active.docs.some(doc => ['GOING_TO_PASSENGER', 'TRIP_STARTED'].includes(doc.data().status))) throw new Error('El conductor ya tiene un viaje activo.');
        tx.update(rideRef, {
          ...fields,
          priceHistory: FieldValue.arrayUnion({
            by: 'PASSENGER',
            price: offer.total,
            atMs: Date.now(),
            label: `Pasajero aceptó Bs ${offer.total} con ${driver.name || 'conductor'}`,
          }),
        });
        tx.update(driverSnap.ref, { offeredRideId: FieldValue.delete() });
        return { accepted: true, fields };
      });
      if (result.accepted) {
        await db.collection('active_requests').doc(rideId).update(result.fields!).catch(() => {});
        await sendPush([driverId], { title: '¡Aceptaron tu oferta!', body: 'El pasajero aceptó tu precio. Abre LlamaGO para ver el viaje.', url: `/?openRide=${encodeURIComponent(rideId)}`, tag: `offer-accepted-${rideId}`, urgent: true }).catch(() => 0);
      }
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ ok: false }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : 'No se pudo procesar la oferta.' }, { status: 409 });
  }
}
