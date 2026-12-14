/**
 * Prueba cerrada end-to-end contra el Emulador local de Firestore (puerto 8080).
 * No toca producción ni envía notificaciones reales.
 *
 * Ejecutar con:
 *   npm run test:closed
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const assert = require('assert/strict');
const ts = require('typescript');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  console.error('Falta FIRESTORE_EMULATOR_HOST. Ejecuta usando: npm run test:closed');
  process.exit(1);
}

const app = getApps().length ? getApps()[0] : initializeApp({ projectId: 'llamago-closed-test' });
const db = getFirestore(app);

function loadTs(relPath, extraModules = {}) {
  const fullPath = path.join(process.cwd(), relPath);
  const code = ts.transpileModule(fs.readFileSync(fullPath, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInThisContext(`(function(require, exports, module) { ${code}\n})`, { filename: fullPath })(
    (name) => {
      if (name in extraModules) return extraModules[name];
      if (name.startsWith('@/')) {
        const mapped = name.slice(2);
        return loadTs(mapped.endsWith('.ts') ? mapped : `${mapped}.ts`, extraModules);
      }
      if (name.startsWith('./') || name.startsWith('../')) {
        const resolved = path.relative(process.cwd(), path.resolve(path.dirname(fullPath), name));
        const tsFile = resolved.endsWith('.ts') ? resolved : `${resolved}.ts`;
        if (fs.existsSync(path.join(process.cwd(), tsFile))) return loadTs(tsFile, extraModules);
      }
      return require(name);
    },
    exports,
    { exports },
  );
  return exports;
}

const sentPushes = [];
let currentCallerUid = null;

const sharedMocks = {
  'server-only': {},
  'firebase-admin/firestore': { FieldValue },
  'next/server': {
    NextRequest: class {},
    NextResponse: {
      json: (body, init = {}) => ({ status: init.status || 200, body }),
    },
  },
  '@/lib/firebaseAdmin': { getAdminDb: () => db },
  '@/lib/safety': { verifyCaller: async () => currentCallerUid },
  '@/lib/push': {
    driverUids: async () => [],
    sendPush: async (uids, payload) => {
      sentPushes.push({ uids, payload });
      return uids.length;
    },
  },
  './push': {
    driverUids: async () => [],
    sendPush: async (uids, payload) => {
      sentPushes.push({ uids, payload });
      return uids.length;
    },
  },
};

const dispatch = loadTs('lib/dispatch.ts', sharedMocks);
const delivery = loadTs('lib/delivery.ts', sharedMocks);
const regions = loadTs('lib/regions.ts', sharedMocks);
const fares = loadTs('lib/fares.ts', sharedMocks);
const faresServer = loadTs('lib/faresServer.ts', { ...sharedMocks, '@/lib/fares': fares });
const dispatchServer = loadTs('lib/dispatchServer.ts', {
  ...sharedMocks,
  './dispatch': dispatch,
  './delivery': delivery,
  './regions': regions,
});
const rideOffersRoute = loadTs('app/api/ride-offers/route.ts', {
  ...sharedMocks,
  '@/lib/dispatch': dispatch,
  '@/lib/delivery': delivery,
  '@/lib/regions': regions,
  '@/lib/fares': fares,
  '@/lib/faresServer': faresServer,
});

function fakeReq(body) {
  return { json: async () => body };
}

async function seedEmulator() {
  const now = Date.now();
  const pickup = { lat: -11.0064, lng: -66.0736, name: 'Plaza Principal Riberalta' };
  const driverLoc = { lat: -11.0095, lng: -66.0710 }; // ~0.4-0.5 km (dentro de primer km gratis)
  const farLoc = { lat: -11.0280, lng: -66.0736 };    // ~2.4 km (aplica recargo de recojo)

  await db.collection('system_config').doc('fares_RIBERALTA').set({
    pickupSurchargeEnabled: true,
    pickupFreeKm: 1,
    pickupPerKmBs: 0.5,
    pickupMaxBs: 4,
    taxiAutoBaseBs: 8,
    taxiAutoPerKmBs: 1.8,
    taxiAutoMinBs: 11,
  });

  await db.collection('users').doc('test_passenger').set({
    name: 'Pasajero Prueba',
    role: 'PASSENGER',
    city: 'RIBERALTA',
  });

  // 1. Conductor dual (Moto + Taxi Auto aprobados, activo en MOTOTAXI, placa de moto MOTO-123)
  await db.collection('driver_verifications').doc('test_driver_dual').set({ status: 'APPROVED' });
  await db.collection('driver_vehicles').doc('veh_dual_moto').set({
    driverId: 'test_driver_dual',
    type: 'MOTOTAXI',
    model: 'HONDA XR 150L',
    plate: 'MOTO-123',
    status: 'APPROVED',
  });
  await db.collection('driver_vehicles').doc('veh_dual_auto').set({
    driverId: 'test_driver_dual',
    type: 'TAXI_AUTO',
    model: 'SUZUKI SX4',
    plate: 'AUTO-999',
    status: 'APPROVED',
  });
  await db.collection('online_drivers').doc('test_driver_dual').set({
    vehicleType: 'MOTOTAXI',
    vehicleModel: 'HONDA XR 150L',
    plate: 'MOTO-123',
    autoClass: 'ESTANDAR',
    multiVehicleRequests: true,
    currentLocation: farLoc,
    connectedAtMs: now,
    lastActive: Timestamp.fromMillis(now),
    name: 'Fernando Prueba',
    rating: 5.0,
    ratingCount: 12,
  });

  // 2. Conductor solo moto
  await db.collection('driver_verifications').doc('test_driver_moto').set({ status: 'APPROVED' });
  await db.collection('driver_vehicles').doc('veh_moto_only').set({
    driverId: 'test_driver_moto',
    type: 'MOTOTAXI',
    model: 'BOXER 150',
    status: 'APPROVED',
  });
  await db.collection('online_drivers').doc('test_driver_moto').set({
    vehicleType: 'MOTOTAXI',
    vehicleModel: 'BOXER 150',
    multiVehicleRequests: true,
    currentLocation: driverLoc,
    connectedAtMs: now,
    lastActive: Timestamp.fromMillis(now),
  });

  // 3. Conductor con auto PENDIENTE
  await db.collection('driver_verifications').doc('test_driver_pending').set({ status: 'APPROVED' });
  await db.collection('driver_vehicles').doc('veh_pend_moto').set({
    driverId: 'test_driver_pending',
    type: 'MOTOTAXI',
    model: 'WAVE 110',
    status: 'APPROVED',
  });
  await db.collection('driver_vehicles').doc('veh_pend_auto').set({
    driverId: 'test_driver_pending',
    type: 'TAXI_AUTO',
    model: 'TOYOTA COROLLA',
    status: 'PENDING',
  });
  await db.collection('online_drivers').doc('test_driver_pending').set({
    vehicleType: 'MOTOTAXI',
    vehicleModel: 'WAVE 110',
    multiVehicleRequests: true,
    currentLocation: driverLoc,
    connectedAtMs: now,
    lastActive: Timestamp.fromMillis(now),
  });

  // 4. Cliente antiguo sin multiVehicleRequests (activo en MOTOTAXI aunque tenga auto)
  await db.collection('driver_verifications').doc('test_driver_legacy').set({ status: 'APPROVED' });
  await db.collection('driver_vehicles').doc('veh_leg_auto').set({
    driverId: 'test_driver_legacy',
    type: 'TAXI_AUTO',
    model: 'NISSAN SENTRA',
    status: 'APPROVED',
  });
  await db.collection('online_drivers').doc('test_driver_legacy').set({
    vehicleType: 'MOTOTAXI',
    vehicleModel: 'MOTO VIEJA',
    currentLocation: driverLoc,
    connectedAtMs: now,
    lastActive: Timestamp.fromMillis(now),
  });

  return { now, pickup };
}

async function run() {
  const { now, pickup } = await seedEmulator();

  // Paso 1: Pasajero crea pedido de TAXI_AUTO
  const rideId = 'ride_closed_taxi_1';
  await db.collection('rides').doc(rideId).set({
    passengerId: 'test_passenger',
    passengerName: 'Pasajero Prueba',
    serviceType: 'TAXI_AUTO',
    tier: 'ESTANDAR',
    status: 'SEARCHING_DRIVER',
    price: 12,
    pickup,
    destination: { lat: -11.0180, lng: -66.0690, name: 'Mercado Central' },
    createdAtMs: now,
    passengerAliveAtMs: now,
  });

  // Paso 2: Dispatch del servidor contra Firestore emulado
  sentPushes.length = 0;
  const rideData = (await db.collection('rides').doc(rideId).get()).data();
  const dispatchRes = await dispatchServer.pushRideWave(db, rideId, rideData);
  assert.equal(dispatchRes.sent, 1, `Debe notificar solo a 1 conductor, envió a ${dispatchRes.sent}`);
  assert.deepEqual(sentPushes[0].uids, ['test_driver_dual']);
  assert.match(sentPushes[0].payload.title, /Taxi Auto/i);

  // Paso 3: Pasajero sube +Bs 1 mientras espera
  await db.collection('rides').doc(rideId).update({ price: 13 });
  const bumpedData = (await db.collection('rides').doc(rideId).get()).data();
  sentPushes.length = 0;
  const bumpRes = await dispatchServer.pushRideBoost(db, rideId, bumpedData);
  assert.equal(bumpRes.sent, 1);
  assert.deepEqual(sentPushes[0].uids, ['test_driver_dual']);
  assert.match(sentPushes[0].payload.title, /Bs 13/);

  // Paso 4: Conductor solo moto intenta ofertar en TAXI_AUTO -> debe ser rechazado
  currentCallerUid = 'test_driver_moto';
  const rejectedOffer = await rideOffersRoute.POST(fakeReq({ rideId, action: 'offer' }));
  assert.equal(rejectedOffer.status, 409);

  // Paso 5: Conductor dual oferta en TAXI_AUTO (aun estando activo en MOTOTAXI)
  currentCallerUid = 'test_driver_dual';
  const acceptedOfferReq = await rideOffersRoute.POST(fakeReq({ rideId, action: 'offer' }));
  assert.equal(acceptedOfferReq.status, 200, JSON.stringify(acceptedOfferReq.body));
  assert.equal(acceptedOfferReq.body.ok, true);
  assert.equal(typeof acceptedOfferReq.body.offer.pickupFee, 'number');
  assert.equal(acceptedOfferReq.body.offer.vehicleType, 'TAXI_AUTO');
  assert.equal(acceptedOfferReq.body.offer.vehicleModel, 'SUZUKI SX4');

  // Paso 6: Pasajero acepta la oferta del conductor dual
  currentCallerUid = 'test_passenger';
  const acceptRes = await rideOffersRoute.POST(fakeReq({
    rideId,
    action: 'accept',
    driverId: 'test_driver_dual',
    createdAtMs: acceptedOfferReq.body.offer.createdAtMs,
  }));
  assert.equal(acceptRes.status, 200, JSON.stringify(acceptRes.body));

  const finalRide = (await db.collection('rides').doc(rideId).get()).data();
  assert.equal(finalRide.status, 'GOING_TO_PASSENGER');
  assert.equal(finalRide.driverId, 'test_driver_dual');
  assert.equal(finalRide.vehicleType, 'TAXI_AUTO');
  assert.equal(finalRide.motorcycle, 'SUZUKI SX4');
  assert.equal(finalRide.plate || '', '', 'No debe reutilizar la placa MOTO-123 cuando cambia de vehículo');

  // Paso 7: Pedido REMOLCADA debe incluir a conductores con moto aprobada
  const towId = 'ride_closed_tow_1';
  await db.collection('rides').doc(towId).set({
    passengerId: 'test_passenger',
    serviceType: 'REMOLCADA',
    status: 'SEARCHING_DRIVER',
    price: 15,
    pickup,
    createdAtMs: now,
    passengerAliveAtMs: now,
  });
  sentPushes.length = 0;
  const towData = (await db.collection('rides').doc(towId).get()).data();
  const towDispatch = await dispatchServer.pushRideWave(db, towId, towData);
  assert.equal(towDispatch.sent, 4, `Remolcada debe notificar a los 4 conductores con moto aprobada, envió a ${towDispatch.sent}`);

  console.log('✅ PRUEBA CERRADA TAXI AUTO OK:', {
    taxiAutoNotified: ['test_driver_dual'],
    bumpNotified: ['test_driver_dual'],
    pickupFee: acceptedOfferReq.body.offer.pickupFee,
    assignedVehicle: `${finalRide.vehicleType} (${finalRide.motorcycle})`,
    towNotifiedCount: towDispatch.sent,
  });
}

run().catch((err) => {
  console.error('❌ Falló la prueba cerrada:', err);
  process.exit(1);
});
