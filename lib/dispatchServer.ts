import 'server-only';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { canServe, classAllows, effectiveAgeMs, etaMin, fmtDist, tierFor, waveAt } from './dispatch';
import { distanceKm } from './delivery';
import { regionAt } from './regions';
import { driverUids, sendPush } from './push';

const PRESENCE_MS = 2 * 60 * 1000;
/** Turno máximo para un conductor conectado en segundo plano (con avisos push activados). */
const SHIFT_MS = 8 * 60 * 60 * 1000;
/** Si el pedido supera 8 min o el pasajero lleva >2.5 min fuera de la app, se caduca y no se avisa a conductores. */
const MAX_SEARCH_MS = 8 * 60 * 1000;
const PASSENGER_ALIVE_MS = 150 * 1000;
const snippet = (t: unknown) => String(t || '').replace(/\s+/g, ' ').slice(0, 80);

export async function canReceiveRide(db: Firestore, uid: string, driver: Record<string, any>, service: string) {
  // Older clients only understand the currently active vehicle.
  if (driver.multiVehicleRequests !== true) return canServe(driver.vehicleType, service);
  const [person, vehicles] = await Promise.all([
    db.collection('driver_verifications').doc(uid).get(),
    db.collection('driver_vehicles').where('driverId', '==', uid).get(),
  ]);
  return person.data()?.status === 'APPROVED' && vehicles.docs.some((v) =>
    v.data().status === 'APPROVED' && canServe(v.data().type, service));
}

/**
 * Avisos al celular por oleadas: manda la solicitud a los conductores conectados que ya entran en el círculo
 * de esta oleada (los más cercanos primero) y que todavía no recibieron aviso. En la última oleada también
 * avisa a los conductores desconectados que tienen avisos activados. Nunca avisa dos veces al mismo.
 */
export async function pushRideWave(db: Firestore, rideId: string, ride: Record<string, any>) {
  const now = Date.now();
  const createdMs = Number(ride.createdAtMs) || now;
  const aliveMs = Number(ride.passengerAliveAtMs) || 0;
  if (now - createdMs > MAX_SEARCH_MS || (aliveMs && now - aliveMs > PASSENGER_ALIVE_MS)) {
    await db.collection('rides').doc(rideId).update({
      status: 'CANCELLED',
      expired: true,
      cancelledAtMs: now,
      updatedAt: FieldValue.serverTimestamp(),
    }).catch(() => {});
    await db.collection('active_requests').doc(rideId).delete().catch(() => {});
    return { skipped: true, expired: true };
  }
  const age = effectiveAgeMs(now - createdMs, ride.tier);
  // "Ahorro": todavía no toca avisar
  if (age < 0) return { skipped: true };
  const { index, radiusKm } = waveAt(age);
  const pickup = ride.pickup;
  const already = new Set<string>(ride.pushedTo || []);
  const dest = ride.destination?.name ? ` → ${snippet(ride.destination.name)}` : '';
  const price = ride.meter ? `desde Bs ${ride.price} (taxímetro)` : `Bs ${ride.price}`;

  const online = await db.collection('online_drivers').get();
  const eligible = new Set((await Promise.all(online.docs.map(async (d) => {
    const x = d.data();
    const last = typeof x.lastActive?.toMillis === 'function' ? x.lastActive.toMillis() : (Number(x.connectedAtMs) || 0);
    if (!last || now - last > (x.backgroundPush === true ? SHIFT_MS : PRESENCE_MS) || d.id === ride.passengerId || already.has(d.id) || !classAllows(x.autoClass, ride.tier)) return null;
    try { return await canReceiveRide(db, d.id, x, ride.serviceType) ? d.id : null; }
    catch (error) { console.warn('ride eligibility', d.id, error); return null; }
  }))).filter((id): id is string => id !== null));
  const near: { uid: string; km: number }[] = [];
  const onlineIds = new Set<string>();
  for (const d of online.docs) {
    const x = d.data();
    const last = typeof x.lastActive?.toMillis === 'function' ? x.lastActive.toMillis() : (Number(x.connectedAtMs) || 0);
    const maxAge = x.backgroundPush === true ? SHIFT_MS : PRESENCE_MS;
    if (!last || now - last > maxAge) continue;
    onlineIds.add(d.id);
    if (d.id === ride.passengerId || already.has(d.id) || !classAllows(x.autoClass, ride.tier) || !eligible.has(d.id)) continue;
    const loc = x.currentLocation;
    if (!loc || !pickup || !Number.isFinite(loc.lat)) { if (!Number.isFinite(radiusKm)) near.push({ uid: d.id, km: NaN }); continue; }
    // otra ciudad = otro cajón (aunque sea la última oleada, "todos")
    if (regionAt(loc.lat, loc.lng) !== regionAt(pickup.lat, pickup.lng)) continue;
    const km = distanceKm(loc, pickup);
    if (km <= radiusKm) near.push({ uid: d.id, km });
  }
  near.sort((a, b) => (a.km || 99) - (b.km || 99));

  // Cada conductor recibe su propio texto (a cuánto está); se mandan en paralelo para no pasar el tiempo límite
  const counts = await Promise.all(near.map(({ uid, km }) => {
    const tier = Number.isFinite(km) ? tierFor(km) : 'normal';
    const service = ride.serviceType === 'TAXI_AUTO' ? 'Taxi Auto' : ride.serviceType === 'MOTOCAR' ? 'Motocar' : 'Mototaxi';
    const title = tier === 'golden' ? `⚡ ${service} a ${fmtDist(km)} de ti` : Number.isFinite(km) ? `🚕 ${service} a ${fmtDist(km)} de ti` : `🚕 Solicitan ${service}`;
    const body = `${price}${dest}${Number.isFinite(km) ? ` · llegas en ~${etaMin(km)} min` : ''}`;
    return sendPush([uid], { title, body, url: `/?openRide=${encodeURIComponent(rideId)}`, tag: `ride-${rideId}`, urgent: true }).catch(() => 0);
  }));
  let sent = counts.reduce((a, b) => a + b, 0);
  const notified = near.map((n) => n.uid);

  // Última oleada: nadie cercano lo tomó → también a los que tienen la app cerrada (con avisos activados)
  // (sin ubicación de los que tienen la app cerrada: solo se hace en Riberalta; otras ciudades, solo conectados)
  if (!Number.isFinite(radiusKm) && !ride.pushOffline && (!pickup || regionAt(pickup.lat, pickup.lng) === 'RIBERALTA') && !['COMFORT', 'PREMIUM'].includes(ride.tier)) {
    const vehicle = ride.serviceType === 'REMOLCADA' ? 'MOTOTAXI' : ride.serviceType;
    const offline = (await driverUids(vehicle)).filter((u) => u !== ride.passengerId && !already.has(u) && !onlineIds.has(u));
    if (offline.length) {
      const service = ride.serviceType === 'TAXI_AUTO' ? 'Taxi Auto' : ride.serviceType === 'MOTOCAR' ? 'Motocar' : 'viaje';
      sent += await sendPush(offline, { title: `🚕 Solicitan ${service}`, body: `${price}${dest} · conéctate para tomarlo`, url: `/?openRide=${encodeURIComponent(rideId)}`, tag: `ride-${rideId}`, urgent: true });
      notified.push(...offline);
    }
  }

  await db.collection('rides').doc(rideId).update({
    pushWave: index,
    ...(notified.length ? { pushedTo: FieldValue.arrayUnion(...notified) } : {}),
    ...(!Number.isFinite(radiusKm) ? { pushOffline: true } : {}),
  });
  return { wave: index, radiusKm: Number.isFinite(radiusKm) ? radiusKm : null, sent, notified: notified.length };
}

/**
 * Aviso por AUMENTO DE PRECIO (Price Boost). Se manda a todos los conductores
 * que pueden servir el viaje (conectados y con avisos activados), sin importar
 * la oleada: el pasajero subió el precio y queremos que lo escuchen más.
 * No toca pushedTo (así siguen llegando las oleadas normales).
 */
export async function pushRideBoost(db: Firestore, rideId: string, ride: Record<string, any>) {
  const now = Date.now();
  const createdMs = Number(ride.createdAtMs) || now;
  if (now - createdMs > MAX_SEARCH_MS) return { skipped: true, expired: true };
  if (ride.status !== 'SEARCHING_DRIVER' || ride.driverId) return { skipped: true };

  const pickup = ride.pickup;
  const dest = ride.destination?.name ? ` → ${snippet(ride.destination.name)}` : '';
  const price = ride.meter ? `desde Bs ${ride.price} (taxímetro)` : `Bs ${ride.price}`;
  const boosted = Number(ride.price) - (Number(ride.boostStartPrice) || Number(ride.price));
  const extra = boosted > 0 ? ` (+${boosted} Bs de aumento)` : '';

  const online = await db.collection('online_drivers').get();
  const onlineIds = new Set(online.docs.map((d) => d.id));
  const eligible = new Set((await Promise.all(online.docs.map(async (d) => {
    const x = d.data();
    const last = typeof x.lastActive?.toMillis === 'function' ? x.lastActive.toMillis() : (Number(x.connectedAtMs) || 0);
    if (!last || now - last > (x.backgroundPush === true ? SHIFT_MS : PRESENCE_MS) || d.id === ride.passengerId || !classAllows(x.autoClass, ride.tier)) return null;
    try { return await canReceiveRide(db, d.id, x, ride.serviceType) ? d.id : null; }
    catch (error) { console.warn('ride eligibility', d.id, error); return null; }
  }))).filter((id): id is string => id !== null));
  const near: { uid: string; km: number }[] = [];
  for (const d of online.docs) {
    const x = d.data();
    const last = typeof x.lastActive?.toMillis === 'function' ? x.lastActive.toMillis() : (Number(x.connectedAtMs) || 0);
    const maxAge = x.backgroundPush === true ? SHIFT_MS : PRESENCE_MS;
    if (!last || now - last > maxAge) continue;
    if (d.id === ride.passengerId || !classAllows(x.autoClass, ride.tier) || !eligible.has(d.id)) continue;
    const loc = x.currentLocation;
    if (!loc || !pickup || !Number.isFinite(loc.lat)) { near.push({ uid: d.id, km: NaN }); continue; }
    if (regionAt(loc.lat, loc.lng) !== regionAt(pickup.lat, pickup.lng)) continue;
    near.push({ uid: d.id, km: distanceKm(loc, pickup) });
  }
  near.sort((a, b) => (a.km || 99) - (b.km || 99));

  // También los que tienen avisos activados pero la app cerrada (solo Riberalta y nunca Confort/Premium)
  const notifiedIds = new Set(near.map((n) => n.uid));
  if ((!pickup || regionAt(pickup.lat, pickup.lng) === 'RIBERALTA') && !['COMFORT', 'PREMIUM'].includes(ride.tier)) {
    const vehicle = ride.serviceType === 'REMOLCADA' ? 'MOTOTAXI' : ride.serviceType;
    const offline = (await driverUids(vehicle)).filter((u) => u !== ride.passengerId && !notifiedIds.has(u) && !onlineIds.has(u));
    for (const u of offline) near.push({ uid: u, km: NaN });
  }

  const counts = await Promise.all(near.map(({ uid, km }) => {
    const tier = Number.isFinite(km) ? tierFor(km) : 'normal';
    const title = tier === 'golden'
      ? `💰 ¡Precio subió a ${price}!`
      : `💰 Subieron el precio: ${price}`;
    const body = `${extra}${dest}${Number.isFinite(km) ? ` · a ${fmtDist(km)} de ti` : ''}`.trim();
    return sendPush([uid], {
      title,
      body,
      url: `/?openRide=${encodeURIComponent(rideId)}`,
      tag: `ride-boost-${rideId}`,
      urgent: true,
      pushType: 'ride_boost',
      extraData: { rideId, price: String(ride.price) },
    }).catch(() => 0);
  }));
  const sent = counts.reduce((a: number, b: number) => a + b, 0);
  return { sent, notified: near.length };
}
