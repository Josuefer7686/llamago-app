import 'server-only';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { notifyAdmin } from '@/lib/safety';
import { driverUids, sendPush } from '@/lib/push';
import { trackJob } from '@/lib/rewardsServer';
import { TELEGRAM_ADMIN_CHAT_ID, TELEGRAM_TOKEN, escapeMarkdown, telegramApi } from '@/lib/telegram';
import {
  ACTIVE_STATUSES, AD_SLOTS, COMMISSION_BS, MAX_ITEM_QTY, MAX_NOTE, MAX_TIP, PROMO_ORDERS, TIP_OPTIONS, promoCustomerFee, promoGift, bs, deliveryFeeFor, deliveryMeterFeeFor, distanceKm, roadKm, unitPriceFor,
  type AdSlot, type DeliveryOrder, type MenuItem, type OpenOrder, type Restaurant,
} from '@/lib/delivery';

type Res = { ok: boolean; error?: string; id?: string };
const fail = (error: string): Res => ({ ok: false, error });
const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Aviso push sin frenar la respuesta más de 4 s (en el servidor, esperar es necesario para que salga). */
const pushSafe = (p: Promise<unknown>) => Promise.race([p.catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);

/** Cuántos pedidos de la promoción de bienvenida le quedan a esta persona. */
export async function promoLeft(db: Firestore, uid: string): Promise<number> {
  const used = Number((await db.collection('delivery_promos').doc(uid).get()).data()?.used || 0);
  return Math.max(0, PROMO_ORDERS - used);
}

/** Pedidos que aún no terminan de una persona (cliente o repartidor). */
async function activeOrdersOf(db: Firestore, field: 'customerId' | 'driverId', uid: string) {
  const snap = await db.collection('delivery_orders').where(field, '==', uid).get();
  return snap.docs.filter((d) => ACTIVE_STATUSES.includes(d.data().status));
}

/** Crea el pedido. Los precios salen SIEMPRE de la base de datos, nunca del teléfono. */
export async function createOrder(db: Firestore, uid: string, body: any): Promise<Res> {
  const user = (await db.collection('users').doc(uid).get()).data();
  if (!user) return fail('Tu cuenta no está lista. Vuelve a iniciar sesión.');
  if (user.role === 'DRIVER') return fail('Los conductores no piden delivery con esta cuenta.');

  if ((await activeOrdersOf(db, 'customerId', uid)).length) return fail('Ya tienes un pedido en curso. Espera a que termine.');

  const rSnap = await db.collection('restaurants').doc(clean(body.restaurantId, 80)).get();
  const rest = rSnap.exists ? ({ id: rSnap.id, ...rSnap.data() } as Restaurant) : null;
  if (!rest || !rest.active) return fail('Ese restaurante ya no está disponible.');
  if (!rest.open) return fail('El restaurante está cerrado ahora.');

  const lines: any[] = Array.isArray(body.items) ? body.items.slice(0, 30) : [];
  if (!lines.length) return fail('Tu carrito está vacío.');

  const refs = [...new Set(lines.map((l) => clean(l.itemId, 80)))].map((id) => db.collection('menu_items').doc(id));
  const docs = await db.getAll(...refs);
  const menu = new Map<string, MenuItem>();
  for (const d of docs) if (d.exists) menu.set(d.id, { id: d.id, ...d.data() } as MenuItem);

  const items: DeliveryOrder['items'] = [];
  let subtotal = 0;
  for (const l of lines) {
    const item = menu.get(clean(l.itemId, 80));
    if (!item || item.restaurantId !== rest.id) return fail('Un producto del carrito ya no existe.');
    if (!item.available) return fail(`"${item.name}" se agotó. Quítalo del carrito.`);
    const qty = Math.floor(num(l.qty));
    if (!(qty >= 1 && qty <= MAX_ITEM_QTY)) return fail('Cantidad inválida.');
    if (item.sizes?.length && !item.sizes.some((s) => s.id === l.sizeId)) return fail(`Elige el tamaño de "${item.name}".`);
    const ids = (a: unknown) => (Array.isArray(a) ? a.map((x) => clean(x, 40)).slice(0, 20) : []);
    const price = unitPriceFor(item, l.sizeId ? clean(l.sizeId, 40) : undefined, ids(l.extraIds), ids(l.sauceIds));
    items.push({ itemId: item.id, name: item.name, qty, unitPrice: price.unit, optionsLabel: price.label, notes: clean(l.notes, MAX_NOTE) });
    subtotal += price.unit * qty;
  }
  subtotal = Math.round(subtotal * 100) / 100;
  if (rest.minOrder && subtotal < rest.minOrder) return fail(`El pedido mínimo es ${bs(rest.minOrder)}.`);

  const a = body.address || {};
  const lat = num(a.lat), lng = num(a.lng);
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180) || (lat === 0 && lng === 0)) return fail('No pudimos ubicar tu dirección. Activa tu ubicación.');
  const rawText = clean(a.text, 160);
  const text = rawText.length >= 3 ? rawText : 'Ubicación exacta (GPS)';
  const km = roadKm({ lat: rest.lat, lng: rest.lng }, { lat, lng });
  if (km > 12) return fail('Tu dirección está muy lejos de este restaurante.');
  const preferredVehicle: 'MOTOTAXI' | 'BICI' = body.preferredVehicle === 'BICI' ? 'BICI' : 'MOTOTAXI';
  const fee = deliveryFeeFor(km, preferredVehicle);
  // Delivery ahora es 100 % prepago por QR para evitar cancelaciones costosas.
  const payment = body.paymentMethod === 'CASH' ? 'CASH' : 'QR';
  const adRef = (AD_SLOTS as readonly string[]).includes(body.adRef) ? (body.adRef as AdSlot) : undefined;
  const promo = (await promoLeft(db, uid)) > 0;
  const customerFee = promo ? promoCustomerFee(fee) : fee;
  // La comida se paga por adelantado por QR; el envío (taxímetro) se cobra al entregar.
  const qrTotal = payment === 'QR' ? subtotal : Math.round((subtotal + customerFee) * 100) / 100;

  const id = `del-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const order: DeliveryOrder = {
    id, customerId: uid, customerName: clean(user.name, 80) || 'Cliente',
    customerPhone: clean(user.phone, 30),
    restaurantId: rest.id, restaurantName: rest.name, restaurantAddress: rest.address,
    restaurantPhone: rest.phone || '', restaurantLoc: { lat: rest.lat, lng: rest.lng },
    items, subtotal, deliveryFee: fee, customerFee, promo, ...(adRef ? { adRef } : {}), total: qrTotal, distanceKm: km,
    preferredVehicle,
    shippingPaidOnDelivery: payment === 'QR',
    address: { text, reference: clean(a.reference, 120), lat, lng },
    paymentMethod: payment,
    ...(payment === 'QR' ? { paymentStatus: 'PENDING_QR' as const } : {}),
    note: clean(body.note, MAX_NOTE),
    status: payment === 'QR' ? 'AWAITING_PAYMENT' : 'PLACED',
    createdAtMs: Date.now(),
  };
  const batch = db.batch();
  batch.set(db.collection('delivery_orders').doc(id), order);
  if (payment !== 'QR') {
    batch.set(db.collection('delivery_open').doc(id), openOrderFrom(order));
  }
  if (promo) batch.set(db.collection('delivery_promos').doc(uid), { used: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await batch.commit();

  if (payment !== 'QR') {
    void notifyAdmin(`🍔 Nuevo pedido de delivery\n${rest.name}\n${order.customerName} · ${bs(order.total)} (efectivo)\n${text}`);
    await pushSafe((async () => sendPush(await driverUids(), { title: '🍔 Nuevo pedido de delivery', body: `${rest.name} · ganas ${bs(fee)}`, tag: `del-${id}`, urgent: true }))());
  }
  return { ok: true, id };
}

/** Construye la vista pública de un pedido sin exponer teléfono ni ubicación exacta ni subtotal de comida. */
export function openOrderFrom(o: DeliveryOrder): OpenOrder {
  return {
    id: o.id,
    restaurantName: o.restaurantName,
    restaurantAddress: o.restaurantAddress,
    restaurantLoc: o.restaurantLoc,
    addressText: o.address.text,
    destLoc: { lat: round3(o.address.lat), lng: round3(o.address.lng) },
    itemsCount: o.items.reduce((t, i) => t + i.qty, 0),
    itemsSummary: o.items.slice(0, 4).map((i) => `${i.qty}× ${i.name}`).join(', ') + (o.items.length > 4 ? '…' : ''),
    deliveryFee: o.deliveryFee,
    total: o.deliveryFee,
    promo: !!o.promo,
    gift: o.promo ? Math.max(0, o.deliveryFee - (o.customerFee ?? o.deliveryFee)) : 0,
    paymentMethod: o.paymentMethod,
    distanceKm: o.distanceKm,
    createdAtMs: o.createdAtMs || Date.now(),
  };
}

async function driverCheck(db: Firestore, uid: string): Promise<Res | null> {
  const user = (await db.collection('users').doc(uid).get()).data();
  if (!user || user.role !== 'DRIVER') return fail('Solo los conductores pueden hacer esto.');
  const ver = (await db.collection('driver_verifications').doc(uid).get()).data();
  if (ver?.status !== 'APPROVED') return fail('Tu verificación de conductor aún no está aprobada.');
  return null;
}

export async function acceptOrder(db: Firestore, uid: string, orderId: string): Promise<Res> {
  const bad = await driverCheck(db, uid);
  if (bad) return bad;
  if ((await activeOrdersOf(db, 'driverId', uid)).length) return fail('Termina tu pedido actual antes de tomar otro.');
  const [userSnap, onlineSnap] = await Promise.all([
    db.collection('users').doc(uid).get(),
    db.collection('online_drivers').doc(uid).get(),
  ]);
  const user = userSnap.data() || {};
  const startLoc = onlineSnap.data()?.currentLocation;
  const ref = db.collection('delivery_orders').doc(orderId);
  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const o = snap.data();
      if (!o || o.status !== 'PLACED') throw new Error('Otro repartidor ya tomó este pedido.');
      const pickupKm = startLoc && Number.isFinite(startLoc.lat) && o.restaurantLoc
        ? roadKm({ lat: Number(startLoc.lat), lng: Number(startLoc.lng) }, o.restaurantLoc)
        : 0;
      tx.update(ref, {
        status: 'ACCEPTED', driverId: uid, driverName: clean(user.name, 80) || 'Repartidor',
        driverPhone: clean(user.phone, 30), driverVehicle: clean(user.motorcycle || user.vehicleType, 60),
        pickupKm,
        acceptedAtMs: Date.now(),
      });
      tx.delete(db.collection('delivery_open').doc(orderId));
    });
  } catch (e: any) {
    return fail(e?.message || 'No se pudo tomar el pedido.');
  }
  await pushSafe((async () => {
    const o = (await ref.get()).data();
    if (o) await sendPush([o.customerId], { title: '¡Tu pedido fue aceptado! 🛵', body: `${o.driverName || 'Un repartidor'} está yendo a ${o.restaurantName}.`, tag: `del-${orderId}`, urgent: true });
  })());
  return { ok: true };
}

/** El repartidor suelta el pedido (antes de recogerlo): vuelve a buscarse otro. */
export async function releaseOrder(db: Firestore, uid: string, orderId: string): Promise<Res> {
  const ref = db.collection('delivery_orders').doc(orderId);
  try {
    await db.runTransaction(async (tx) => {
      const o = (await tx.get(ref)).data() as DeliveryOrder | undefined;
      if (!o || o.driverId !== uid || o.status !== 'ACCEPTED') throw new Error('No puedes soltar este pedido.');
      tx.update(ref, {
        status: 'PLACED', driverId: FieldValue.delete(), driverName: FieldValue.delete(), driverPhone: FieldValue.delete(),
        driverVehicle: FieldValue.delete(), driverLoc: FieldValue.delete(), acceptedAtMs: FieldValue.delete(),
      });
      tx.set(db.collection('delivery_open').doc(orderId), openOrderFrom(o));
    });
  } catch (e: any) {
    return fail(e?.message || 'No se pudo soltar el pedido.');
  }
  return { ok: true };
}

export async function pickupOrder(db: Firestore, uid: string, orderId: string): Promise<Res> {
  const ref = db.collection('delivery_orders').doc(orderId);
  try {
    await db.runTransaction(async (tx) => {
      const o = (await tx.get(ref)).data();
      if (!o || o.driverId !== uid || o.status !== 'ACCEPTED') throw new Error('Este pedido no está listo para recoger.');
      const now = Date.now();
      const arrivedMs = Number(o.arrivedRestaurantAtMs || 0);
      const waitMinutes = arrivedMs > 0 ? Math.max(0, Math.round((now - arrivedMs) / 60000)) : 0;
      const meter = deliveryMeterFeeFor(Number(o.pickupKm || 0), Number(o.distanceKm || 0), waitMinutes, o.preferredVehicle === 'BICI' ? 'BICI' : 'MOTOTAXI');
      const finalFee = meter.total + Number(o.tip || 0);
      const finalCustomerFee = o.promo ? promoCustomerFee(finalFee) : finalFee;
      tx.update(ref, {
        status: 'PICKED_UP',
        pickedUpAtMs: now,
        waitMinutes,
        waitFee: meter.waitFee,
        deliveryFee: finalFee,
        customerFee: finalCustomerFee,
      });
    });
  } catch (e: any) {
    return fail(e?.message || 'No se pudo actualizar.');
  }
  await pushSafe((async () => {
    const o = (await ref.get()).data();
    if (o) await sendPush([o.customerId], { title: 'Tu pedido va en camino 🛵', body: `${o.driverName || 'Tu repartidor'} ya recogió tu pedido.`, tag: `del-${orderId}`, urgent: true });
  })());
  return { ok: true };
}

/** Bolivia no usa horario de verano: UTC-4. */
const boliviaNow = () => new Date(Date.now() - 4 * 3600 * 1000);

export async function deliverOrder(db: Firestore, uid: string, orderId: string): Promise<Res> {
  const ref = db.collection('delivery_orders').doc(orderId);
  const userRef = db.collection('users').doc(uid);
  const boxRef = db.collection('driver_boxes').doc(uid);
  let deliveredOrder: DeliveryOrder | undefined;
  let driverQr = '';
  let driverName = 'Repartidor';
  let driverPhone = '';
  try {
    await db.runTransaction(async (tx) => {
      const o = (await tx.get(ref)).data() as DeliveryOrder | undefined;
      if (!o || o.driverId !== uid || o.status !== 'PICKED_UP') throw new Error('Primero marca que recogiste el pedido.');
      const user = (await tx.get(userRef)).data() || {};
      const box = (await tx.get(boxRef)).data() || {};
      deliveredOrder = o;
      driverQr = String(user.deliveryPayoutQr || '');
      driverName = clean(user.name, 80) || o.driverName || 'Repartidor';
      driverPhone = clean(user.phone, 30) || o.driverPhone || '';

      const free = Number(user.freeTripsRemaining || 0);
      const balance = Number(user.walletBalance || 0);
      if (o.promo) {
        // Promoción de bienvenida: sin comisión, y recibe como CRÉDITO la mitad del envío que no pagó el cliente (no es efectivo).
        const gift = Math.max(0, Math.round((o.deliveryFee - (o.customerFee ?? o.deliveryFee)) * 100) / 100);
        tx.update(userRef, { walletBalance: Math.round((balance + gift) * 100) / 100 });
      } else if (free > 0) tx.update(userRef, { freeTripsRemaining: free - 1 });
      else tx.update(userRef, { walletBalance: Math.max(0, Math.round((balance - COMMISSION_BS) * 100) / 100) });

      const now = boliviaNow();
      const today = now.toISOString().slice(0, 10);
      const time = now.toISOString().slice(11, 16);
      const sameDay = box.todayDate === today;
      const trip = { id: o.id, date: 'Hoy', time, pickup: o.restaurantName, destination: o.address.text, price: o.deliveryFee, passengerName: o.customerName, delivery: true };
      tx.set(boxRef, {
        driverId: uid,
        totalIncome: Number(box.totalIncome || 0) + o.deliveryFee,
        todayIncome: (sameDay ? Number(box.todayIncome || 0) : 0) + o.deliveryFee,
        todayDate: today,
        totalTrips: Number(box.totalTrips || 0) + 1,
        trips: [trip, ...((box.trips as any[]) || [])].slice(0, 50),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });

      tx.update(ref, { status: 'DELIVERED', deliveredAtMs: Date.now() });
    });
  } catch (e: any) {
    return fail(e?.message || 'No se pudo cerrar el pedido.');
  }
  await (async () => {
    if (deliveredOrder) {
      await trackJob(db, { kind: 'DELIVERY', jobId: orderId, driverId: uid, customerId: String(deliveredOrder.customerId || ''), price: Number(deliveredOrder.deliveryFee || 0) }).catch((e) => console.warn('rewards delivery', e));
    }
  })().catch(() => {});
  await pushSafe((async () => {
    if (deliveredOrder) {
      await sendPush([deliveredOrder.customerId], { title: '¡Pedido entregado! ✅', body: 'Que lo disfrutes. Gracias por pedir con LlamaGO.', tag: `del-${orderId}`, urgent: true });
    }
  })());
  // Avisar al admin en Telegram: si el envío se cobra al entregar, no requiere transferencia por envío.
  if (deliveredOrder && deliveredOrder.paymentMethod === 'QR') {
    const collectBs = deliveredOrder.customerFee ?? deliveredOrder.deliveryFee;
    if (deliveredOrder.shippingPaidOnDelivery) {
      void notifyAdmin(
        `✅ DELIVERY ENTREGADO\n🏪 ${deliveredOrder.restaurantName}\n🛵 ${driverName} (${driverPhone || 'sin tel'})\n💵 Envio cobrado al entregar: ${bs(collectBs)} (taximetro: recojo ${deliveredOrder.pickupKm ?? 0} km + entrega ${deliveredOrder.distanceKm} km, espera ${deliveredOrder.waitMinutes ?? 0} min)\n🧾 Pedido: ${deliveredOrder.id}`,
      );
      return { ok: true };
    }
    const payoutBs = deliveredOrder.promo ? (deliveredOrder.customerFee ?? deliveredOrder.deliveryFee) : deliveredOrder.deliveryFee;
    const msgLines = [
      '✅ *DELIVERY ENTREGADO — PAGAR AL REPARTIDOR*',
      '━━━━━━━━━━━━━━━━━━━━━━━',
      `🏪 *Local:* ${escapeMarkdown(deliveredOrder.restaurantName)}`,
      `🛵 *Repartidor:* ${escapeMarkdown(driverName)} (${escapeMarkdown(driverPhone || 'sin tel')})`,
      `💵 *Transferir a su QR:* *${bs(payoutBs)}*${deliveredOrder.promo ? ' (envío promo; el resto ya se sumó como crédito en billetera)' : ''}`,
      `🧾 *Pedido:* \`${deliveredOrder.id}\``,
    ];
    if (driverQr && TELEGRAM_TOKEN && TELEGRAM_ADMIN_CHAT_ID) {
      const m = driverQr.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (m) {
        const buf = Buffer.from(m[2], 'base64');
        const blob = new Blob([buf], { type: m[1] });
        const tg = new FormData();
        tg.append('chat_id', TELEGRAM_ADMIN_CHAT_ID);
        tg.append('caption', msgLines.join('\n'));
        tg.append('parse_mode', 'Markdown');
        tg.append('photo', blob, 'qr-repartidor.jpg');
        void fetch(telegramApi('sendPhoto'), { method: 'POST', body: tg }).catch(() => {});
      } else {
        void notifyAdmin(`${msgLines.join('\n').replace(/\*/g, '')}\n📎 QR personal adjunto (formato no reconocido)`);
      }
    } else {
      void notifyAdmin(`${msgLines.join('\n').replace(/\*/g, '')}\n⚠️ Este repartidor aún no subió su QR personal en Billetera.`);
    }
  }
  return { ok: true };
}

/** El cliente suma un extra al envío mientras nadie acepta: va 100 % al repartidor y se vuelve a avisar a todos. */
export async function tipOrder(db: Firestore, uid: string, orderId: string, amount: number): Promise<Res> {
  if (![1, ...TIP_OPTIONS].includes(amount)) return fail('Monto no válido.');
  const ref = db.collection('delivery_orders').doc(orderId);
  let restaurant = '', fee = 0, total = 0;
  try {
    await db.runTransaction(async (tx) => {
      const o = (await tx.get(ref)).data() as DeliveryOrder | undefined;
      if (!o || o.customerId !== uid) throw new Error('Pedido no encontrado.');
      if (o.status !== 'PLACED') throw new Error('Este pedido ya no está buscando repartidor.');
      const tip = Number(o.tip || 0);
      if (tip + amount > MAX_TIP) throw new Error(`Ya ofreciste el máximo extra (${bs(MAX_TIP)}).`);
      fee = o.deliveryFee + amount;
      total = o.shippingPaidOnDelivery ? o.total : Math.round((o.total + amount) * 100) / 100;
      restaurant = o.restaurantName;
      tx.update(ref, { tip: tip + amount, deliveryFee: fee, customerFee: (o.customerFee ?? o.deliveryFee) + amount, total });
      tx.set(db.collection('delivery_open').doc(orderId), { deliveryFee: fee, total: fee, createdAtMs: Date.now() }, { merge: true });
    });
  } catch (e: any) {
    return fail(e?.message || 'No se pudo subir el envío.');
  }
  await pushSafe((async () => sendPush(await driverUids(), { title: '💸 Subieron el envío', body: `${restaurant} · ahora ganas ${bs(fee)}`, tag: `del-${orderId}`, urgent: true }))());
  return { ok: true };
}

export async function cancelOrder(db: Firestore, uid: string, orderId: string, reason: string): Promise<Res> {
  const ref = db.collection('delivery_orders').doc(orderId);
  try {
    await db.runTransaction(async (tx) => {
      const o = (await tx.get(ref)).data() as DeliveryOrder | undefined;
      if (!o || o.customerId !== uid) throw new Error('Pedido no encontrado.');
      if (o.status === 'PICKED_UP') throw new Error('Tu pedido ya va en camino y no se puede cancelar.');
      if (!['AWAITING_PAYMENT', 'PLACED', 'ACCEPTED'].includes(o.status)) throw new Error('Este pedido ya terminó.');
      tx.update(ref, { status: 'CANCELLED', cancelledAtMs: Date.now(), cancelReason: clean(reason, 100) || 'Cancelado por el cliente' });
      tx.delete(db.collection('delivery_open').doc(orderId));
      if (o.promo) tx.set(db.collection('delivery_promos').doc(uid), { used: FieldValue.increment(-1) }, { merge: true });
    });
  } catch (e: any) {
    return fail(e?.message || 'No se pudo cancelar.');
  }
  await pushSafe((async () => {
    const o = (await ref.get()).data();
    if (o?.driverId) await sendPush([o.driverId], { title: 'Pedido cancelado', body: `El cliente canceló el pedido de ${o.restaurantName}.`, tag: `del-${orderId}`, urgent: true });
  })());
  return { ok: true };
}

export async function updateDriverLocation(db: Firestore, uid: string, orderId: string, lat: number, lng: number): Promise<Res> {
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return fail('Ubicación inválida.');
  const ref = db.collection('delivery_orders').doc(orderId);
  const o = (await ref.get()).data();
  if (!o || o.driverId !== uid || !['ACCEPTED', 'PICKED_UP'].includes(o.status)) return fail('Sin pedido activo.');
  const updates: Record<string, any> = { driverLoc: { lat, lng, at: Date.now() } };
  if (o.status === 'ACCEPTED' && !o.arrivedRestaurantAtMs && o.restaurantLoc && distanceKm({ lat, lng }, o.restaurantLoc) <= 0.12) {
    updates.arrivedRestaurantAtMs = Date.now();
  }
  await ref.update(updates);
  return { ok: true };
}
