import 'server-only';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { distanceKm } from './delivery';
import { canReceiveRide } from './dispatchServer';
import {
  CATEGORY_LABELS,
  calcErrandBreakdown,
  cleanErrandImage,
  cleanErrandText,
  ERRAND_ACTIVE_STATUSES,
  type ErrandCategory,
  type ErrandChatType,
  type ErrandStatus,
} from './errands';
import { DEFAULT_FARES, type ErrandsFareConfig } from './fares';
import { readFares } from './faresServer';
import { sendPush } from './push';
import { regionAt } from './regions';

const snippet = (t: unknown, max = 90) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function faresSnapshot(cfg: ErrandsFareConfig) {
  return {
    baseBs: cfg.baseBs,
    includedKm: cfg.includedKm,
    perKmExtraBs: cfg.perKmExtraBs,
    freeWaitMin: cfg.freeWaitMin,
    waitPerMinBs: cfg.waitPerMinBs,
    maxWaitFeeBs: cfg.maxWaitFeeBs,
    commissionBs: cfg.commissionBs,
  };
}

function readErrandCfg(raw: any): ErrandsFareConfig {
  const d = DEFAULT_FARES.errands;
  if (!raw || typeof raw !== 'object') return d;
  return {
    baseBs: Number.isFinite(Number(raw.baseBs)) ? Number(raw.baseBs) : d.baseBs,
    includedKm: Number.isFinite(Number(raw.includedKm)) ? Number(raw.includedKm) : d.includedKm,
    perKmExtraBs: Number.isFinite(Number(raw.perKmExtraBs)) ? Number(raw.perKmExtraBs) : d.perKmExtraBs,
    freeWaitMin: Number.isFinite(Number(raw.freeWaitMin)) ? Number(raw.freeWaitMin) : d.freeWaitMin,
    waitPerMinBs: Number.isFinite(Number(raw.waitPerMinBs)) ? Number(raw.waitPerMinBs) : d.waitPerMinBs,
    maxWaitFeeBs: Number.isFinite(Number(raw.maxWaitFeeBs)) ? Number(raw.maxWaitFeeBs) : d.maxWaitFeeBs,
    commissionBs: Number.isFinite(Number(raw.commissionBs)) ? Number(raw.commissionBs) : d.commissionBs,
  };
}

async function driverUidsForErrands(db: Firestore): Promise<string[]> {
  const snap = await db.collection('driver_verifications').where('status', '==', 'APPROVED').get();
  return snap.docs.map((d) => d.id);
}

export interface CreateErrandInput {
  category: ErrandCategory;
  description: string;
  estimatedBudgetBs?: number | null;
  preferredVehicle?: 'MOTOTAXI' | 'BICI';
  storePlace?: { lat?: number | null; lng?: number | null; name?: string; isOpenLocation?: boolean };
  deliveryPlace: { lat: number; lng: number; name?: string };
}

export async function createErrand(db: Firestore, uid: string, input: CreateErrandInput) {
  const description = cleanErrandText(input.description, 320);
  if (description.length < 4) throw new Error('Describe brevemente qué necesitas en tu mandado.');
  const lat = Number(input.deliveryPlace?.lat), lng = Number(input.deliveryPlace?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error('Marca dónde te entregamos el mandado.');

  const region = regionAt(lat, lng) || 'RIBERALTA';
  const cfg = (await readFares(false, region)).errands;

  const isOpen = input.storePlace?.isOpenLocation === true ||
    !Number.isFinite(Number(input.storePlace?.lat)) ||
    !Number.isFinite(Number(input.storePlace?.lng));
  const storeName = cleanErrandText(
    input.storePlace?.name || (isOpen ? 'Donde quede más cerca (a coordinar)' : 'Lugar indicado'),
    120,
  );
  const deliveryName = cleanErrandText(input.deliveryPlace?.name || 'Tu ubicación', 120);
  const category: ErrandCategory =
    input.category === 'PICKUP_DROP' || input.category === 'CUSTOM' ? input.category : 'SHOPPING';
  const rawBudget = Number(input.estimatedBudgetBs);
  const estimatedBudgetBs = Number.isFinite(rawBudget) && rawBudget > 0 ? Math.min(2000, Math.round(rawBudget)) : null;

  const userSnap = await db.collection('users').doc(uid).get();
  const user = userSnap.data() || {};
  const existing = await db.collection('errand_orders').where('passengerId', '==', uid).get();
  if (existing.docs.some((d) => ERRAND_ACTIVE_STATUSES.includes(d.data().status as ErrandStatus))) {
    throw new Error('Ya tienes un mandado en curso.');
  }

  const now = Date.now();
  const id = `err-${now}-${Math.random().toString(36).slice(2, 7)}`;
  const storePlace = isOpen
    ? { isOpenLocation: true, name: storeName, lat: null, lng: null }
    : {
        isOpenLocation: false,
        name: storeName,
        lat: Number(input.storePlace!.lat),
        lng: Number(input.storePlace!.lng),
      };
  const deliveryPlace = { lat, lng, name: deliveryName };
  const preferredVehicle: 'MOTOTAXI' | 'BICI' = input.preferredVehicle === 'BICI' ? 'BICI' : 'MOTOTAXI';
  const baseFeeBs = preferredVehicle === 'BICI' ? Math.max(8, cfg.baseBs - 4) : cfg.baseBs;

  const order = {
    id,
    category,
    categoryLabel: CATEGORY_LABELS[category],
    description,
    estimatedBudgetBs,
    preferredVehicle,
    storePlace,
    deliveryPlace,
    passengerId: uid,
    passengerName: cleanErrandText(user.name || 'Cliente', 80),
    passengerPhone: cleanErrandText(user.phone || '', 30),
    driverId: '',
    driverName: '',
    driverPhone: '',
    driverVehicleType: '',
    driverVehicleModel: '',
    driverPlate: '',
    driverPayoutQr: '',
    status: 'SEARCHING_DRIVER' as ErrandStatus,
    region,
    fares: faresSnapshot(cfg),
    baseFeeBs,
    routeKm: 0,
    distanceFeeBs: 0,
    waitMinutes: 0,
    waitFeeBs: 0,
    currentTotalBs: baseFeeBs,
    extraToCollectBs: 0,
    initialPrice: baseFeeBs,
    priceHistory: [
      { by: 'SYSTEM', price: baseFeeBs, atMs: now, label: `Mandado creado (${preferredVehicle === 'BICI' ? 'Bicicleta' : 'Mototaxi'}) · Base Bs ${baseFeeBs}` },
    ],
    createdAtMs: now,
    updatedAtMs: now,
    createdAt: FieldValue.serverTimestamp(),
  };

  const openDoc = {
    id,
    category,
    categoryLabel: CATEGORY_LABELS[category],
    description: snippet(description, 120),
    estimatedBudgetBs,
    storeName,
    storePlace,
    isOpenLocation: isOpen,
    deliveryName,
    deliveryPlace,
    baseFeeBs: cfg.baseBs,
    passengerId: uid,
    passengerName: order.passengerName,
    region,
    createdAtMs: now,
  };

  await db.runTransaction(async (tx) => {
    tx.set(db.collection('errand_orders').doc(id), order);
    tx.set(db.collection('errand_open').doc(id), openDoc);
  });

  // Notificar conductores conectados + aprobados
  const online = await db.collection('online_drivers').get();
  const targets = new Set<string>();
  for (const d of online.docs) {
    if (d.id === uid) continue;
    const x = d.data();
    const ok = await canReceiveRide(db, d.id, x, String(x.vehicleType || 'MOTOTAXI')).catch(() => false);
    if (ok) targets.add(d.id);
  }
  if (region === 'RIBERALTA') {
    for (const d of await driverUidsForErrands(db)) {
      if (d !== uid) targets.add(d);
    }
  }
  if (targets.size > 0) {
    await sendPush([...targets], {
      title: `🛍️ Nuevo mandado · Base Bs ${cfg.baseBs}`,
      body: `${snippet(description, 70)} · ${storeName} → ${deliveryName}`,
      url: `/?openErrand=${encodeURIComponent(id)}`,
      tag: `errand-${id}`,
      urgent: true,
      pushType: 'errand_new',
      extraData: { errandId: id, baseBs: String(cfg.baseBs) },
    }).catch(() => 0);
  }

  return order;
}

export async function acceptErrand(db: Firestore, driverUid: string, errandId: string) {
  const now = Date.now();
  const result = await db.runTransaction(async (tx) => {
    const orderRef = db.collection('errand_orders').doc(errandId);
    const openRef = db.collection('errand_open').doc(errandId);
    const userRef = db.collection('users').doc(driverUid);
    const verRef = db.collection('driver_verifications').doc(driverUid);

    const [orderSnap, userSnap, verSnap, vehiclesSnap, activeRides, activeErrands] = await Promise.all([
      tx.get(orderRef),
      tx.get(userRef),
      tx.get(verRef),
      tx.get(db.collection('driver_vehicles').where('driverId', '==', driverUid)),
      tx.get(db.collection('rides').where('driverId', '==', driverUid)),
      tx.get(db.collection('errand_orders').where('driverId', '==', driverUid)),
    ]);

    const order = orderSnap.data();
    const user = userSnap.data();
    if (!order || order.status !== 'SEARCHING_DRIVER' || order.driverId) {
      throw new Error('Este mandado ya fue tomado por otro conductor.');
    }
    if (order.passengerId === driverUid) throw new Error('No puedes aceptar tu propio mandado.');
    if (!user || verSnap.data()?.status !== 'APPROVED' || !vehiclesSnap.docs.some((v) => v.data().status === 'APPROVED')) {
      throw new Error('Tu cuenta de conductor debe estar aprobada.');
    }
    const driverQr = cleanErrandImage(user.deliveryPayoutQr);
    if (!driverQr) {
      throw new Error('NEED_QR: Sube tu QR personal (con vencimiento mínimo de 1 año) en Billetera para aceptar mandados.');
    }
    if (activeRides.docs.some((d) => ['GOING_TO_PASSENGER', 'TRIP_STARTED'].includes(d.data().status))) {
      throw new Error('Termina tu viaje actual antes de tomar un mandado.');
    }
    if (activeErrands.docs.some((d) => ERRAND_ACTIVE_STATUSES.includes(d.data().status as ErrandStatus))) {
      throw new Error('Ya tienes un mandado en curso.');
    }

    const approvedVehicle = vehiclesSnap.docs.find((v) => v.data().status === 'APPROVED')?.data();
    const driverName = cleanErrandText(user.name || 'Conductor', 80);
    const cfg = readErrandCfg(order.fares);

    tx.update(orderRef, {
      driverId: driverUid,
      driverName,
      driverPhone: cleanErrandText(user.phone || '', 30),
      driverVehicleType: String(approvedVehicle?.type || user.vehicleType || 'MOTOTAXI'),
      driverVehicleModel: cleanErrandText(approvedVehicle?.model || user.motorcycle || '', 80),
      driverPlate: cleanErrandText(user.plate || '', 24),
      driverPayoutQr: driverQr,
      status: 'AWAITING_BASE_QR' as ErrandStatus,
      acceptedAtMs: now,
      updatedAtMs: now,
      priceHistory: FieldValue.arrayUnion({
        by: 'DRIVER',
        price: cfg.baseBs,
        atMs: now,
        label: `${driverName} aceptó · esperando pago base QR Bs ${cfg.baseBs}`,
      }),
    });
    tx.delete(openRef);

    return {
      passengerId: String(order.passengerId),
      driverName,
      baseBs: Number(order.baseFeeBs || cfg.baseBs),
      budgetBs: Number(order.estimatedBudgetBs || 0) > 0 ? Number(order.estimatedBudgetBs) : null,
      driverQr,
    };
  });

  // Enviar automáticamente el QR personal del conductor al chat del mandado
  const qrCaption = result.budgetBs
    ? `💳 Paga aquí todo el presupuesto que pusiste (Bs ${result.budgetBs}). El servicio del mandado se paga al entregar. Descarga el QR y sube tu comprobante aquí en el chat.`
    : `💳 Este es mi QR personal. Cualquier gasto que acordemos para tu mandado puedes pagarlo aquí y subir tu comprobante en este chat.`;

  await db
    .collection('errand_orders')
    .doc(errandId)
    .collection('messages')
    .add({
      senderId: driverUid,
      senderRole: 'DRIVER',
      type: 'QR',
      text: qrCaption,
      imageData: result.driverQr,
      createdAtMs: now,
      createdAt: FieldValue.serverTimestamp(),
    })
    .catch(() => {});

  await sendPush([result.passengerId], {
    title: '🛍️ ¡Conductor asignado a tu mandado!',
    body: `${result.driverName} aceptó y envió su QR al chat. Descárgalo y sube tu comprobante para iniciar.`,
    url: `/?openErrand=${encodeURIComponent(errandId)}`,
    tag: `errand-accept-${errandId}`,
    urgent: true,
    pushType: 'errand_accepted',
    extraData: { errandId, driverName: result.driverName },
  }).catch(() => 0);

  return { ok: true };
}

export async function submitBaseReceipt(db: Firestore, passengerUid: string, errandId: string, rawImg: unknown) {
  const receipt = cleanErrandImage(rawImg);
  if (!receipt) throw new Error('Sube una imagen válida del comprobante (PNG o JPG).');
  const now = Date.now();
  const result = await db.runTransaction(async (tx) => {
    const ref = db.collection('errand_orders').doc(errandId);
    const snap = await tx.get(ref);
    const order = snap.data();
    if (!order || order.passengerId !== passengerUid) throw new Error('Mandado no encontrado.');
    if (order.status !== 'AWAITING_BASE_QR') throw new Error('El mandado no está esperando comprobante.');
    tx.update(ref, {
      status: 'VERIFYING_BASE' as ErrandStatus,
      baseReceiptImg: receipt,
      baseReceiptAtMs: now,
      baseRejectReason: FieldValue.delete(),
      updatedAtMs: now,
    });
    return { driverId: String(order.driverId), passengerName: String(order.passengerName || 'Cliente'), baseBs: readErrandCfg(order.fares).baseBs };
  });

  if (result.driverId) {
    await sendPush([result.driverId], {
      title: `💳 ¡Comprobante de Bs ${result.baseBs} recibido!`,
      body: `${result.passengerName} envió su comprobante. Verifícalo en tu app para iniciar el mandado.`,
      url: `/?openErrand=${encodeURIComponent(errandId)}`,
      tag: `errand-receipt-${errandId}`,
      urgent: true,
      pushType: 'errand_receipt',
      extraData: { errandId },
    }).catch(() => 0);
  }
  return { ok: true };
}

export async function verifyBaseReceipt(db: Firestore, driverUid: string, errandId: string, approved: boolean, reason?: string) {
  const now = Date.now();
  const cleanReason = cleanErrandText(reason || 'El comprobante no coincide o aún no acreditó.', 180);
  const result = await db.runTransaction(async (tx) => {
    const ref = db.collection('errand_orders').doc(errandId);
    const snap = await tx.get(ref);
    const order = snap.data();
    if (!order || order.driverId !== driverUid) throw new Error('Mandado no encontrado.');
    if (order.status !== 'VERIFYING_BASE') throw new Error('No hay comprobante pendiente por revisar.');
    const cfg = readErrandCfg(order.fares);
    if (approved) {
      tx.update(ref, {
        status: 'GOING_TO_PLACE' as ErrandStatus,
        baseVerifiedAtMs: now,
        baseRejectReason: FieldValue.delete(),
        updatedAtMs: now,
        priceHistory: FieldValue.arrayUnion({
          by: 'DRIVER',
          price: cfg.baseBs,
          atMs: now,
          label: 'Pago base verificado · Mandado iniciado',
        }),
      });
    } else {
      tx.update(ref, {
        status: 'AWAITING_BASE_QR' as ErrandStatus,
        baseRejectReason: cleanReason,
        updatedAtMs: now,
        priceHistory: FieldValue.arrayUnion({
          by: 'DRIVER',
          price: cfg.baseBs,
          atMs: now,
          label: `Comprobante rechazado: ${cleanReason}`,
        }),
      });
    }
    return { passengerId: String(order.passengerId), driverName: String(order.driverName || 'Tu conductor') };
  });

  await sendPush([result.passengerId], {
    title: approved ? '✅ Pago verificado · Mandado en curso' : '⚠️ Comprobante rechazado',
    body: approved
      ? `${result.driverName} confirmó tu pago de base y ya salió a hacer tu mandado.`
      : `${result.driverName}: ${cleanReason} Sube otro comprobante para iniciar.`,
    url: `/?openErrand=${encodeURIComponent(errandId)}`,
    tag: `errand-verify-${errandId}`,
    urgent: true,
    pushType: approved ? 'errand_started' : 'errand_rejected',
    extraData: { errandId },
  }).catch(() => 0);

  return { ok: true };
}

export async function markAtPlace(
  db: Firestore,
  driverUid: string,
  errandId: string,
  proofPhoto?: unknown,
  driverLat?: number,
  driverLng?: number,
) {
  const now = Date.now();
  const cleanPhoto = cleanErrandImage(proofPhoto);

  const result = await db.runTransaction(async (tx) => {
    const ref = db.collection('errand_orders').doc(errandId);
    const snap = await tx.get(ref);
    const order = snap.data();
    if (!order || order.driverId !== driverUid) throw new Error('Mandado no encontrado.');
    if (order.status !== 'GOING_TO_PLACE') throw new Error('El mandado no está rumbo al lugar.');

    const isOpen = order.storePlace?.isOpenLocation === true;
    // Candado 1: si es "cualquier tienda", exige foto en vivo real del lugar
    if (isOpen && !cleanPhoto) {
      throw new Error('Toma una foto en vivo del lugar donde compras para iniciar el reloj de espera.');
    }

    // Candado 2: si el cliente fijó tienda con GPS, valida cercanía <= 120m
    if (
      !isOpen &&
      Number.isFinite(Number(order.storePlace?.lat)) &&
      Number.isFinite(Number(order.storePlace?.lng)) &&
      Number.isFinite(driverLat) &&
      Number.isFinite(driverLng)
    ) {
      const distMeters = Math.round(
        distanceKm(
          { lat: Number(driverLat), lng: Number(driverLng) },
          { lat: Number(order.storePlace.lat), lng: Number(order.storePlace.lng) },
        ) * 1000,
      );
      if (distMeters > 120) {
        throw new Error(`Acércate al local para marcar llegada (estás a ${distMeters} m, máximo 120 m).`);
      }
    }

    tx.update(ref, {
      status: 'AT_PLACE' as ErrandStatus,
      arrivedAtPlaceMs: now,
      ...(cleanPhoto ? { arrivalPhoto: cleanPhoto } : {}),
      ...(Number.isFinite(driverLat) && Number.isFinite(driverLng)
        ? { arrivedLocation: { lat: Number(driverLat), lng: Number(driverLng) } }
        : {}),
      updatedAtMs: now,
      priceHistory: FieldValue.arrayUnion({
        by: 'DRIVER',
        price: Number(order.currentTotalBs || 12),
        atMs: now,
        label: cleanPhoto
          ? 'Llegó al lugar con foto en vivo · corre reloj de espera'
          : 'Llegó al lugar · corre reloj de compras/espera',
      }),
    });
    return {
      passengerId: String(order.passengerId),
      driverName: String(order.driverName || 'Tu conductor'),
      placeName: String(order.storePlace?.name || 'el lugar'),
    };
  });

  // Enviar automáticamente la foto al chat del mandado para transparencia total con el cliente
  if (cleanPhoto) {
    await db
      .collection('errand_orders')
      .doc(errandId)
      .collection('messages')
      .add({
        senderId: driverUid,
        senderRole: 'DRIVER',
        type: 'PHOTO',
        text: '📍 Llegué al lugar (foto en vivo verificada)',
        imageData: cleanPhoto,
        createdAtMs: now,
        createdAt: FieldValue.serverTimestamp(),
      })
      .catch(() => {});
  }

  await sendPush([result.passengerId], {
    title: '📍 Tu conductor llegó al lugar',
    body: `${result.driverName} ya está comprando/recogiendo tu mandado (${result.placeName}). Revisa el chat por si necesita confirmar algo.`,
    url: `/?openErrand=${encodeURIComponent(errandId)}`,
    tag: `errand-place-${errandId}`,
    urgent: true,
    pushType: 'errand_at_place',
    extraData: { errandId },
  }).catch(() => 0);
  return { ok: true };
}

export async function markDelivering(db: Firestore, driverUid: string, errandId: string) {
  const now = Date.now();
  const result = await db.runTransaction(async (tx) => {
    const ref = db.collection('errand_orders').doc(errandId);
    const snap = await tx.get(ref);
    const order = snap.data();
    if (!order || order.driverId !== driverUid) throw new Error('Mandado no encontrado.');
    if (!['GOING_TO_PLACE', 'AT_PLACE'].includes(order.status)) {
      throw new Error('El mandado no puede pasar a entrega en este estado.');
    }
    const cfg = readErrandCfg(order.fares);
    const arrivedMs = Number(order.arrivedAtPlaceMs || 0);
    const waitMinutes = arrivedMs > 0
      ? Math.max(Number(order.waitMinutes || 0), Math.floor((now - arrivedMs) / 60000))
      : Number(order.waitMinutes || 0);
    const b = calcErrandBreakdown(Number(order.routeKm || 0), waitMinutes, cfg, order.preferredVehicle === 'BICI' ? 'BICI' : 'MOTOTAXI');
    tx.update(ref, {
      status: 'DELIVERING' as ErrandStatus,
      leftPlaceMs: now,
      waitMinutes: b.waitMinutes,
      waitFeeBs: b.waitFeeBs,
      distanceFeeBs: b.distanceFeeBs,
      currentTotalBs: b.currentTotalBs,
      extraToCollectBs: b.extraToCollectBs,
      updatedAtMs: now,
      priceHistory: FieldValue.arrayUnion({
        by: 'DRIVER',
        price: b.currentTotalBs,
        atMs: now,
        label: `Salió a entregar · Total servicio actual Bs ${b.currentTotalBs}`,
      }),
    });
    return { passengerId: String(order.passengerId), driverName: String(order.driverName || 'Tu conductor'), totalBs: b.currentTotalBs, extraBs: b.extraToCollectBs };
  });

  await sendPush([result.passengerId], {
    title: '🛵 ¡Tu mandado ya va en camino!',
    body: `${result.driverName} va rumbo a ti. Servicio actual: Bs ${result.totalBs}${result.extraBs > 0 ? ` (diferencia al recibir: Bs ${result.extraBs})` : ''}.`,
    url: `/?openErrand=${encodeURIComponent(errandId)}`,
    tag: `errand-delivering-${errandId}`,
    urgent: true,
    pushType: 'errand_delivering',
    extraData: { errandId },
  }).catch(() => 0);
  return { ok: true };
}

export async function updateErrandLocation(
  db: Firestore,
  driverUid: string,
  errandId: string,
  lat: number,
  lng: number,
  simulatedExtraMin = 0,
) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error('Ubicación inválida.');
  const now = Date.now();
  const res = await db.runTransaction(async (tx) => {
    const ref = db.collection('errand_orders').doc(errandId);
    const snap = await tx.get(ref);
    const order = snap.data();
    if (!order || order.driverId !== driverUid) throw new Error('Mandado no encontrado.');
    if (!['GOING_TO_PLACE', 'AT_PLACE', 'DELIVERING'].includes(order.status)) {
      return { skipped: true };
    }
    const cfg = readErrandCfg(order.fares);
    const prev = order.driverLocation;
    let routeKm = Number(order.routeKm || 0);
    if (prev && Number.isFinite(prev.lat) && Number.isFinite(prev.lng)) {
      const stepKm = distanceKm({ lat: prev.lat, lng: prev.lng }, { lat, lng }) * 1.25;
      // Ignora saltos irreales de GPS > 1.5 km en un ping
      if (stepKm > 0.01 && stepKm <= 1.5) routeKm = Math.round((routeKm + stepKm) * 100) / 100;
    }

    let nextStatus = order.status as ErrandStatus;
    let arrivedAtPlaceMs = Number(order.arrivedAtPlaceMs || 0);
    let autoArrived = false;

    const store = order.storePlace;
    if (
      nextStatus === 'GOING_TO_PLACE' &&
      store &&
      store.isOpenLocation !== true &&
      Number.isFinite(store.lat) &&
      Number.isFinite(store.lng)
    ) {
      const distToStoreKm = distanceKm({ lat, lng }, { lat: store.lat, lng: store.lng });
      if (distToStoreKm <= 0.12) {
        nextStatus = 'AT_PLACE';
        arrivedAtPlaceMs = now;
        autoArrived = true;
      }
    }

    let waitMinutes = Number(order.waitMinutes || 0);
    if (nextStatus === 'AT_PLACE' && arrivedAtPlaceMs > 0) {
      waitMinutes = Math.max(0, Math.floor((now - arrivedAtPlaceMs) / 60000) + Math.max(0, simulatedExtraMin));
    }
    const b = calcErrandBreakdown(routeKm, waitMinutes, cfg, order.preferredVehicle === 'BICI' ? 'BICI' : 'MOTOTAXI');
    const prevTotal = Number(order.currentTotalBs || cfg.baseBs);

    const update: Record<string, any> = {
      driverLocation: { lat, lng },
      routeKm,
      distanceFeeBs: b.distanceFeeBs,
      waitMinutes: b.waitMinutes,
      waitFeeBs: b.waitFeeBs,
      currentTotalBs: b.currentTotalBs,
      extraToCollectBs: b.extraToCollectBs,
      updatedAtMs: now,
    };
    if (autoArrived) {
      update.status = 'AT_PLACE';
      update.arrivedAtPlaceMs = now;
    }
    if (b.currentTotalBs !== prevTotal) {
      update.priceHistory = FieldValue.arrayUnion({
        by: 'SYSTEM',
        price: b.currentTotalBs,
        atMs: now,
        label: `Taxímetro en vivo · ${routeKm.toFixed(1)} km · ${b.waitMinutes} min espera`,
      });
    }
    tx.update(ref, update);
    return {
      skipped: false,
      autoArrived,
      passengerId: String(order.passengerId),
      driverName: String(order.driverName || 'Tu conductor'),
      prevTotal,
      currentTotalBs: b.currentTotalBs,
    };
  });

  if (!res.skipped && res.autoArrived && res.passengerId) {
    await sendPush([res.passengerId], {
      title: '📍 Tu conductor llegó al lugar',
      body: `${res.driverName} ya está en el punto del mandado.`,
      url: `/?openErrand=${encodeURIComponent(errandId)}`,
      tag: `errand-place-${errandId}`,
      urgent: true,
      pushType: 'errand_at_place',
      extraData: { errandId },
    }).catch(() => 0);
  }
  return res;
}

export async function completeErrand(db: Firestore, driverUid: string, errandId: string) {
  const now = Date.now();
  const result = await db.runTransaction(async (tx) => {
    const ref = db.collection('errand_orders').doc(errandId);
    const boxRef = db.collection('driver_boxes').doc(driverUid);
    const userRef = db.collection('users').doc(driverUid);
    const [snap, boxSnap, userSnap] = await Promise.all([tx.get(ref), tx.get(boxRef), tx.get(userRef)]);
    const order = snap.data();
    const user = userSnap.data() || {};
    const box = boxSnap.data() || {};
    if (!order || order.driverId !== driverUid) throw new Error('Mandado no encontrado.');
    if (order.status === 'DELIVERED') {
      return {
        alreadyCompleted: true,
        finalTotalBs: Number(order.currentTotalBs || order.baseFeeBs || 12),
        extraToCollectBs: Number(order.extraToCollectBs || 0),
        passengerId: String(order.passengerId),
      };
    }
    if (!['DELIVERING', 'AT_PLACE', 'GOING_TO_PLACE'].includes(order.status)) {
      throw new Error('No se puede completar el mandado en su estado actual.');
    }

    const cfg = readErrandCfg(order.fares);
    const arrivedMs = Number(order.arrivedAtPlaceMs || 0);
    const finalWaitMin =
      order.status === 'AT_PLACE' && arrivedMs > 0
        ? Math.max(Number(order.waitMinutes || 0), Math.floor((now - arrivedMs) / 60000))
        : Number(order.waitMinutes || 0);
    const b = calcErrandBreakdown(Number(order.routeKm || 0), finalWaitMin, cfg, order.preferredVehicle === 'BICI' ? 'BICI' : 'MOTOTAXI');

    const bo = new Date(now - 4 * 3600000);
    const isoDate = bo.toISOString().slice(0, 10);
    const time = bo.toISOString().slice(11, 16);
    const trips: Record<string, any>[] = Array.isArray(box.trips) ? [...box.trips] : [];
    const alreadyRecorded = trips.some((t) => t.id === errandId);
    if (!alreadyRecorded) {
      trips.unshift({
        id: errandId,
        type: 'ERRAND',
        isDelivery: false,
        date: 'Hoy',
        time,
        isoDate,
        pickup: String(order.storePlace?.name || 'Mandado'),
        destination: String(order.deliveryPlace?.name || 'Entrega'),
        price: b.currentTotalBs,
        passengerName: String(order.passengerName || 'Cliente'),
        passengerId: order.passengerId,
        status: 'DELIVERED',
        completedAtMs: now,
      });
    }
    const sum = (items: Record<string, any>[]) => items.reduce((s, t) => s + (Number(t.price) || 0), 0);

    const userUpdate: Record<string, any> = { trips: trips.length };
    if (!alreadyRecorded && cfg.commissionBs > 0) {
      const free = Number(user.freeTripsRemaining || 0);
      const bal = Number(user.walletBalance || 0);
      if (free > 0) userUpdate.freeTripsRemaining = free - 1;
      else if (bal >= cfg.commissionBs) userUpdate.walletBalance = Math.round((bal - cfg.commissionBs) * 100) / 100;
    }

    tx.update(ref, {
      status: 'DELIVERED' as ErrandStatus,
      waitMinutes: b.waitMinutes,
      waitFeeBs: b.waitFeeBs,
      distanceFeeBs: b.distanceFeeBs,
      currentTotalBs: b.currentTotalBs,
      extraToCollectBs: b.extraToCollectBs,
      finalTotalBs: b.currentTotalBs,
      completedAtMs: now,
      updatedAtMs: now,
      priceHistory: FieldValue.arrayUnion({
        by: 'DRIVER',
        price: b.currentTotalBs,
        atMs: now,
        label: `Mandado entregado · Total final Bs ${b.currentTotalBs}`,
      }),
    });
    tx.set(
      boxRef,
      {
        driverId: driverUid,
        driverName: String(order.driverName || user.name || ''),
        trips,
        totalTrips: trips.length,
        totalIncome: sum(trips),
        todayIncome: sum(trips.filter((t) => t.isoDate === isoDate)),
        todayDate: isoDate,
        updatedAtMs: now,
      },
      { merge: true },
    );
    tx.update(userRef, userUpdate);

    return {
      alreadyCompleted: false,
      finalTotalBs: b.currentTotalBs,
      extraToCollectBs: b.extraToCollectBs,
      passengerId: String(order.passengerId),
    };
  });

  if (!result.alreadyCompleted) {
    await sendPush([result.passengerId], {
      title: '✅ ¡Mandado entregado!',
      body: `Total del servicio: Bs ${result.finalTotalBs}. ¡Gracias por usar LlamaGO Mandados!`,
      url: `/?openErrand=${encodeURIComponent(errandId)}`,
      tag: `errand-done-${errandId}`,
      urgent: true,
      pushType: 'errand_delivered',
      extraData: { errandId },
    }).catch(() => 0);
  }

  return result;
}

export async function cancelErrand(db: Firestore, uid: string, errandId: string, reason?: string) {
  const now = Date.now();
  const cleanReason = cleanErrandText(reason || '', 180);
  const res = await db.runTransaction(async (tx) => {
    const ref = db.collection('errand_orders').doc(errandId);
    const openRef = db.collection('errand_open').doc(errandId);
    const snap = await tx.get(ref);
    const order = snap.data();
    if (!order) throw new Error('Mandado no encontrado.');
    const isPassenger = order.passengerId === uid;
    const isDriver = order.driverId === uid;
    if (!isPassenger && !isDriver) throw new Error('No autorizado.');
    const allowed = isPassenger
      ? ['SEARCHING_DRIVER', 'AWAITING_BASE_QR', 'VERIFYING_BASE']
      : ['AWAITING_BASE_QR', 'VERIFYING_BASE'];
    if (!allowed.includes(order.status)) {
      throw new Error('El mandado ya está en marcha y no puede cancelarse así.');
    }
    tx.update(ref, {
      status: 'CANCELLED' as ErrandStatus,
      cancelledBy: isPassenger ? 'PASSENGER' : 'DRIVER',
      cancelReason: cleanReason || (isPassenger ? 'Cancelado por el cliente' : 'Cancelado por el conductor'),
      cancelledAtMs: now,
      updatedAtMs: now,
    });
    tx.delete(openRef);
    return { notifyTarget: isPassenger ? String(order.driverId || '') : String(order.passengerId), isPassenger };
  });

  if (res.notifyTarget) {
    await sendPush([res.notifyTarget], {
      title: 'Mandado cancelado',
      body: res.isPassenger ? 'El cliente canceló el mandado.' : 'El conductor canceló el mandado antes de iniciar.',
      url: `/?openErrand=${encodeURIComponent(errandId)}`,
      tag: `errand-cancel-${errandId}`,
      urgent: true,
    }).catch(() => 0);
  }
  return { ok: true };
}

export async function notifyErrandChat(
  db: Firestore,
  senderUid: string,
  errandId: string,
  msgType: ErrandChatType,
  text?: string,
) {
  const snap = await db.collection('errand_orders').doc(errandId).get();
  const order = snap.data();
  if (!order) return { ok: false };
  const isPassenger = order.passengerId === senderUid;
  const isDriver = order.driverId === senderUid;
  if (!isPassenger && !isDriver) return { ok: false };
  const target = isPassenger ? String(order.driverId || '') : String(order.passengerId || '');
  if (!target) return { ok: true, skipped: true };

  const senderName = isPassenger ? String(order.passengerName || 'Cliente') : String(order.driverName || 'Conductor');
  const title =
    msgType === 'QR'
      ? `📲 ${senderName} envió un QR de pago`
      : msgType === 'RECEIPT'
        ? `🧾 ${senderName} envió un comprobante`
        : msgType === 'PHOTO'
          ? `📷 ${senderName} envió una foto`
          : `💬 ${senderName} en Mandado`;
  const body =
    cleanErrandText(text, 100) ||
    (msgType === 'QR'
      ? 'Abre el chat para ver o guardar el QR.'
      : msgType === 'RECEIPT'
        ? 'Abre el chat para revisar el comprobante.'
        : 'Abre el chat del mandado.');

  const sent = await sendPush([target], {
    title,
    body,
    url: `/?openErrand=${encodeURIComponent(errandId)}`,
    tag: `errand-chat-${errandId}`,
    urgent: true,
    pushType: 'errand_chat',
    extraData: { errandId, msgType },
  }).catch(() => 0);
  return { ok: true, sent };
}
