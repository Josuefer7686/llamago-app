/**
 * Prueba cerrada end-to-end de Mandados contra el Emulador local de Firestore (puerto 8080).
 * No toca producción ni envía notificaciones reales.
 *
 * Ejecutar con:
 *   npm run test:closed:mandados
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const assert = require('assert/strict');
const ts = require('typescript');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  console.error('Falta FIRESTORE_EMULATOR_HOST. Ejecuta usando: npm run test:closed:mandados');
  process.exit(1);
}

const app = getApps().length ? getApps()[0] : initializeApp({ projectId: 'llamago-closed-test-mandados' });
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

const pushMock = {
  driverUids: async () => [],
  sendPush: async (uids, payload) => {
    sentPushes.push({ uids: [...uids], payload });
    return uids.length;
  },
};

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
  '@/lib/push': pushMock,
  './push': pushMock,
};

const { POST } = loadTs('app/api/errands/route.ts', sharedMocks);
const { updateErrandLocation } = loadTs('lib/errandsServer.ts', sharedMocks);

async function callApi(uid, body) {
  currentCallerUid = uid;
  return POST({ json: async () => body });
}

const VALID_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const DRIVER_QR = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mNkYGD4z8BQDwAEgAF/QualIQAAAABJRU5ErkJggg==';

async function seedUsers() {
  const now = Date.now();
  await db.collection('users').doc('pax_mandado').set({
    id: 'pax_mandado',
    name: 'Sofía Cliente',
    phone: '+59171111111',
    role: 'PASSENGER',
  });
  await db.collection('users').doc('drv_sin_qr').set({
    id: 'drv_sin_qr',
    name: 'Conductor Sin QR',
    phone: '+59172222222',
    role: 'DRIVER',
    walletBalance: 20,
    freeTripsRemaining: 0,
  });
  await db.collection('users').doc('drv_con_qr').set({
    id: 'drv_con_qr',
    name: 'Carlos Mandados',
    phone: '+59173333333',
    role: 'DRIVER',
    vehicleType: 'MOTOTAXI',
    motorcycle: 'Honda Wave 110',
    plate: '6677LLG',
    deliveryPayoutQr: DRIVER_QR,
    walletBalance: 15,
    freeTripsRemaining: 0,
  });
  for (const uid of ['drv_sin_qr', 'drv_con_qr']) {
    await db.collection('driver_verifications').doc(uid).set({ status: 'APPROVED' });
    await db.collection('driver_vehicles').doc(`${uid}_moto`).set({
      driverId: uid,
      type: 'MOTOTAXI',
      model: 'Honda Wave 110',
      status: 'APPROVED',
    });
    await db.collection('online_drivers').doc(uid).set({
      vehicleType: 'MOTOTAXI',
      multiVehicleRequests: true,
      currentLocation: { lat: -11.006, lng: -66.074 },
      lastActive: new Date(now),
      connectedAtMs: now,
    });
  }
}

async function run() {
  console.log('=== PRUEBA CERRADA MANDADOS (Firestore Emulator) ===');
  await seedUsers();

  // 1. Cliente crea mandado SIN lugar fijo (ej. "traer un café y dos empanadas donde sea cerca")
  const createRes = await callApi('pax_mandado', {
    action: 'create',
    category: 'SHOPPING',
    description: 'Traer un café caliente y dos empanadas de donde quede más cerca',
    estimatedBudgetBs: 35,
    storePlace: { isOpenLocation: true, name: 'Donde quede más cerca (a coordinar)' },
    deliveryPlace: { lat: -11.0061, lng: -66.0747, name: 'Casa Sofía (Barrio Central)' },
  });
  assert.equal(createRes.status, 200);
  const errandId = createRes.body.order.id;
  assert.equal(createRes.body.order.status, 'SEARCHING_DRIVER');
  assert.equal(createRes.body.order.baseFeeBs, 12);
  assert.ok((await db.collection('errand_open').doc(errandId).get()).exists, 'errand_open debe existir');
  assert.ok(sentPushes.some((p) => p.payload.pushType === 'errand_new'), 'Debe enviar push a conductores');

  // 2. Conductor SIN QR intenta aceptar -> rechazado con NEED_QR
  const noQrAccept = await callApi('drv_sin_qr', { action: 'accept', errandId });
  assert.equal(noQrAccept.status, 409);
  assert.match(noQrAccept.body.error, /NEED_QR/);

  // 3. Conductor CON QR acepta -> AWAITING_BASE_QR y pasajero recibe el QR personal del conductor
  const okAccept = await callApi('drv_con_qr', { action: 'accept', errandId });
  assert.equal(okAccept.status, 200, `accept error: ${okAccept.body?.error}`);
  let doc = (await db.collection('errand_orders').doc(errandId).get()).data();
  assert.equal(doc.status, 'AWAITING_BASE_QR');
  assert.equal(doc.driverPayoutQr, DRIVER_QR);
  assert.equal((await db.collection('errand_open').doc(errandId).get()).exists, false, 'errand_open debe borrarse al aceptar');
  assert.ok(sentPushes.some((p) => p.payload.pushType === 'errand_accepted' && p.uids.includes('pax_mandado')));

  // 4. Comprobante inválido rechazado; comprobante válido -> VERIFYING_BASE
  const badImg = await callApi('pax_mandado', { action: 'submit_base_receipt', errandId, imageData: 'no-es-imagen' });
  assert.equal(badImg.status, 409);
  const goodImg = await callApi('pax_mandado', { action: 'submit_base_receipt', errandId, imageData: VALID_PNG });
  assert.equal(goodImg.status, 200);
  doc = (await db.collection('errand_orders').doc(errandId).get()).data();
  assert.equal(doc.status, 'VERIFYING_BASE');
  assert.ok(sentPushes.some((p) => p.payload.pushType === 'errand_receipt' && p.uids.includes('drv_con_qr')));

  // 5. Conductor rechaza comprobante -> vuelve a AWAITING_BASE_QR con motivo
  const rejectRes = await callApi('drv_con_qr', {
    action: 'verify_base_receipt',
    errandId,
    approved: false,
    reason: 'Falta confirmación bancaria de los Bs 12',
  });
  assert.equal(rejectRes.status, 200);
  doc = (await db.collection('errand_orders').doc(errandId).get()).data();
  assert.equal(doc.status, 'AWAITING_BASE_QR');
  assert.match(doc.baseRejectReason, /Falta confirmación/);
  assert.ok(sentPushes.some((p) => p.payload.pushType === 'errand_rejected'));

  // 6. Pasajero reenvía comprobante y conductor lo verifica -> GOING_TO_PLACE
  await callApi('pax_mandado', { action: 'submit_base_receipt', errandId, imageData: VALID_PNG });
  const approveRes = await callApi('drv_con_qr', { action: 'verify_base_receipt', errandId, approved: true });
  assert.equal(approveRes.status, 200);
  doc = (await db.collection('errand_orders').doc(errandId).get()).data();
  assert.equal(doc.status, 'GOING_TO_PLACE');
  assert.ok(sentPushes.some((p) => p.payload.pushType === 'errand_started'));

  // 7. Chat notificaciones: conductor envía QR de la tienda para compras y pasajero manda comprobante/foto
  const chatQr = await callApi('drv_con_qr', { action: 'notify_chat', errandId, msgType: 'QR', text: 'Aquí el QR de la cafetería (Bs 30)' });
  assert.equal(chatQr.status, 200);
  const chatRec = await callApi('pax_mandado', { action: 'notify_chat', errandId, msgType: 'RECEIPT', text: 'Listo, ya pagué el café' });
  assert.equal(chatRec.status, 200);
  assert.ok(sentPushes.some((p) => p.payload.pushType === 'errand_chat' && p.payload.extraData.msgType === 'QR'));
  assert.ok(sentPushes.some((p) => p.payload.pushType === 'errand_chat' && p.payload.extraData.msgType === 'RECEIPT'));

  // 8. Conductor marca manualmente que llegó al lugar (porque era lugar abierto) y simulamos 9 min de espera + 3.6 km
  const atPlaceRes = await callApi('drv_con_qr', { action: 'mark_at_place', errandId });
  assert.equal(atPlaceRes.status, 200);
  assert.ok(sentPushes.some((p) => p.payload.pushType === 'errand_at_place'));

  // Simulamos movimiento de 3 pasos reales (~0.9 km c/u * 1.25 ≈ 3.3 km total > 2 km incluidos) y 9 min de espera (4 min cobrables = +Bs 2)
  await updateErrandLocation(db, 'drv_con_qr', errandId, -11.006, -66.074, 0);
  await updateErrandLocation(db, 'drv_con_qr', errandId, -11.014, -66.074, 3);
  await updateErrandLocation(db, 'drv_con_qr', errandId, -11.022, -66.074, 6);
  const locUpdate = await updateErrandLocation(db, 'drv_con_qr', errandId, -11.030, -66.074, 9);
  assert.equal(locUpdate.skipped, false);
  assert.ok(locUpdate.currentTotalBs > 12, `Total en vivo debe subir de 12 (obtuvo ${locUpdate.currentTotalBs})`);

  doc = (await db.collection('errand_orders').doc(errandId).get()).data();
  assert.ok(doc.routeKm > 2, `routeKm debe superar 2 km (${doc.routeKm})`);
  assert.ok(doc.waitFeeBs > 0, `waitFeeBs debe sumar por los 9 min (${doc.waitFeeBs})`);
  assert.ok(doc.extraToCollectBs > 0, 'Debe calcular diferencia extra a cobrar al entregar');

  // 9. Pasa a DELIVERING y completa -> DELIVERED + comisión + driver_boxes
  const delivRes = await callApi('drv_con_qr', { action: 'mark_delivering', errandId });
  assert.equal(delivRes.status, 200);
  assert.ok(sentPushes.some((p) => p.payload.pushType === 'errand_delivering'));

  const compRes = await callApi('drv_con_qr', { action: 'complete', errandId });
  assert.equal(compRes.status, 200);
  doc = (await db.collection('errand_orders').doc(errandId).get()).data();
  assert.equal(doc.status, 'DELIVERED');
  assert.ok(doc.finalTotalBs >= 14);
  const drvAfter = (await db.collection('users').doc('drv_con_qr').get()).data();
  assert.equal(drvAfter.walletBalance, 14, 'Debe descontar 1 Bs de comisión (15 -> 14)');
  const boxAfter = (await db.collection('driver_boxes').doc('drv_con_qr').get()).data();
  assert.equal(boxAfter.trips.length, 1);
  assert.equal(boxAfter.trips[0].type, 'ERRAND');
  assert.ok(sentPushes.some((p) => p.payload.pushType === 'errand_delivered'));

  // 10. Segundo mandado: tienda con GPS exacto -> auto-llegada cuando conductor entra a <= 120 m, y luego cancelación temprana en otro
  const create2 = await callApi('pax_mandado', {
    action: 'create',
    category: 'PICKUP_DROP',
    description: 'Recoger llaves en Farmacia Chávez',
    storePlace: { isOpenLocation: false, name: 'Farmacia Chávez', lat: -11.0080, lng: -66.0760 },
    deliveryPlace: { lat: -11.0061, lng: -66.0747, name: 'Casa Sofía' },
  });
  const e2 = create2.body.order.id;
  await callApi('drv_con_qr', { action: 'accept', errandId: e2 });
  await callApi('pax_mandado', { action: 'submit_base_receipt', errandId: e2, imageData: VALID_PNG });
  await callApi('drv_con_qr', { action: 'verify_base_receipt', errandId: e2, approved: true });
  const autoArr = await updateErrandLocation(db, 'drv_con_qr', e2, -11.00805, -66.07605, 0);
  assert.equal(autoArr.autoArrived, true, 'Debe pasar automáticamente a AT_PLACE a <= 120 m de la tienda marcada');
  await callApi('drv_con_qr', { action: 'mark_delivering', errandId: e2 });
  await callApi('drv_con_qr', { action: 'complete', errandId: e2 });

  // Cancelación temprana
  const create3 = await callApi('pax_mandado', {
    action: 'create',
    category: 'CUSTOM',
    description: 'Pagar recibo de luz',
    storePlace: { isOpenLocation: true },
    deliveryPlace: { lat: -11.0061, lng: -66.0747, name: 'Casa Sofía' },
  });
  const e3 = create3.body.order.id;
  const cancelRes = await callApi('pax_mandado', { action: 'cancel', errandId: e3, reason: 'Ya lo pagué' });
  assert.equal(cancelRes.status, 200);
  assert.equal((await db.collection('errand_orders').doc(e3).get()).data().status, 'CANCELLED');

  console.log('✅ Todas las pruebas cerradas de Mandados pasaron:', {
    errand1Total: doc.finalTotalBs,
    errand1Km: doc.routeKm,
    errand1WaitMin: doc.waitMinutes,
    driverWalletAfter: drvAfter.walletBalance - 1,
    totalPushesDispatched: sentPushes.length,
  });
}

run().catch((err) => {
  console.error('❌ Error en prueba cerrada Mandados:', err);
  process.exit(1);
});
