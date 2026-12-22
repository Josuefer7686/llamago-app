#!/usr/bin/env node
/**
 * Puente local en memoria para probar Flutter Delivery en 2 ventanas nativas Linux
 * (Pasajero + Conductor/Delivery) sin tocar Firestore de producción ni gastar cuota Shorebird.
 */
import http from 'node:http';

const PORT = Number(process.env.LOCAL_BRIDGE_PORT || 4199);
const HOST = '127.0.0.1';
const PROD_CATALOG_URL = 'https://llamago-bo.web.app/api/delivery/catalog';

const FALLBACK_CATALOG = {
  restaurants: [
    {
      id: 'pollo-los-angeles-demo',
      name: 'Pollo Los Angeles',
      description: 'Rico pollo al spiedo y broaster',
      category: 'Pollo',
      coverUrl: '',
      address: 'XXG5+J3 Riberalta',
      lat: -11.0065,
      lng: -66.0745,
      phone: '+59170000000',
      hours: 'Lun–Dom · 10:30–23:30',
      open: true,
      active: true,
      prepMinutes: 25,
      kind: 'RESTAURANT',
    },
  ],
  menu: [
    {
      id: 'cuarto-pollo',
      restaurantId: 'pollo-los-angeles-demo',
      name: 'Cuarto de Pollo al Spiedo',
      description: 'Cuarto de pollo al spiedo bien sazonado. Incluye arroz, papas y salsas.',
      price: 32,
      photo: '',
      category: 'Pollo al Spiedo',
      available: true,
    },
    {
      id: 'pollo-entero',
      restaurantId: 'pollo-los-angeles-demo',
      name: 'Pollo Entero al Spiedo',
      description: 'Pollo entero dorado y jugoso. Incluye guarniciones.',
      price: 90,
      photo: '',
      category: 'Pollo al Spiedo',
      available: true,
    },
  ],
};

let catalogCache = null;
async function getCatalog() {
  if (catalogCache) return catalogCache;
  try {
    const res = await fetch(PROD_CATALOG_URL, { signal: AbortSignal.timeout(6000) });
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json.restaurants) && json.restaurants.length > 0) {
        catalogCache = {
          restaurants: json.restaurants,
          menu: Array.isArray(json.menu) ? json.menu : [],
        };
        console.log(`[local-bridge] Catálogo real cargado: ${catalogCache.restaurants.length} locales, ${catalogCache.menu.length} productos`);
        return catalogCache;
      }
    }
  } catch (err) {
    console.warn('[local-bridge] No se pudo cargar catálogo real, usando fallback:', err?.message || err);
  }
  return FALLBACK_CATALOG;
}

function roadKm(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  const km = 2 * R * Math.asin(Math.sqrt(h));
  return Math.round(km * 1.3 * 10) / 10;
}

function deliveryFeeFor(km) {
  return Math.min(30, Math.max(6, Math.round(4 + km)));
}

const orders = new Map();
const errands = new Map();
const errandMessages = new Map();
let driverQr = '';

function readJson(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 5_000_000) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function toOpenView(o) {
  return {
    id: o.id,
    restaurantName: o.restaurantName,
    restaurantAddress: o.restaurantAddress,
    restaurantLoc: o.restaurantLoc,
    addressText: o.address?.text || 'Ubicación exacta (GPS)',
    destLoc: { lat: o.address?.lat, lng: o.address?.lng },
    itemsCount: (o.items || []).reduce((t, i) => t + (i.qty || 1), 0),
    itemsSummary: (o.items || []).map((i) => `${i.qty}× ${i.name}`).join(', '),
    deliveryFee: o.deliveryFee,
    promo: !!o.promo,
    distanceKm: o.distanceKm,
    createdAtMs: o.createdAtMs,
  };
}

function toDriverActiveView(o) {
  return {
    ...toOpenView(o),
    status: o.status,
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    address: o.address,
    driverLoc: o.driverLoc,
    subtotal: 0, // El repartidor nunca ve el precio de los productos
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);

  if (req.method === 'GET' && url.pathname === '/catalog') {
    const cat = await getCatalog();
    return sendJson(res, 200, { ok: true, ...cat });
  }

  if (req.method === 'GET' && url.pathname === '/state') {
    const role = (url.searchParams.get('role') || 'PASSENGER').toUpperCase();
    const all = [...orders.values()].sort((a, b) => b.createdAtMs - a.createdAtMs);
    if (role === 'DRIVER') {
      const open = all.filter((o) => o.status === 'PLACED').map(toOpenView);
      const active = all.find((o) => o.status === 'ACCEPTED' || o.status === 'PICKED_UP');
      return sendJson(res, 200, {
        ok: true,
        open,
        active: active ? toDriverActiveView(active) : null,
        driverQr,
      });
    }
    return sendJson(res, 200, { ok: true, orders: all });
  }

  if (req.method === 'POST' && url.pathname === '/order') {
    const b = await readJson(req);
    const cat = await getCatalog();
    const orderId = String(b.orderId || '');

    switch (b.action) {
      case 'create': {
        const rest = cat.restaurants.find((r) => r.id === b.restaurantId);
        if (!rest) return sendJson(res, 400, { ok: false, error: 'Restaurante no encontrado.' });
        const lines = Array.isArray(b.items) ? b.items : [];
        if (!lines.length) return sendJson(res, 400, { ok: false, error: 'Carrito vacío.' });

        const items = [];
        let subtotal = 0;
        for (const l of lines) {
          const item = cat.menu.find((m) => m.id === l.itemId);
          if (!item) continue;
          const qty = Math.max(1, Math.min(20, Number(l.qty) || 1));
          let unit = Number(item.price) || 0;
          if (l.sizeId && Array.isArray(item.sizes)) {
            const s = item.sizes.find((x) => x.id === l.sizeId);
            if (s) unit += Number(s.extra) || 0;
          }
          if (Array.isArray(l.extraIds) && Array.isArray(item.extras)) {
            for (const eid of l.extraIds) {
              const e = item.extras.find((x) => x.id === eid);
              if (e) unit += Number(e.extra) || 0;
            }
          }
          items.push({ itemId: item.id, name: item.name, qty, unitPrice: unit, optionsLabel: '', notes: String(l.notes || '') });
          subtotal += unit * qty;
        }
        const lat = Number(b.address?.lat) || -11.0125;
        const lng = Number(b.address?.lng) || -66.0685;
        const text = String(b.address?.text || '').trim() || 'Ubicación exacta (GPS)';
        const km = roadKm({ lat: rest.lat, lng: rest.lng }, { lat, lng });
        const fee = deliveryFeeFor(km);
        const promo = true;
        const customerFee = fee - Math.min(10, Math.floor(fee / 2));
        const total = Math.round((subtotal + customerFee) * 100) / 100;
        const id = `del-local-${Date.now()}`;
        const order = {
          id,
          customerId: 'local-pax-1',
          customerName: 'Fernando (Pasajero)',
          customerPhone: '+591 70000000',
          restaurantId: rest.id,
          restaurantName: rest.name,
          restaurantAddress: rest.address || 'Riberalta',
          restaurantLoc: { lat: Number(rest.lat), lng: Number(rest.lng) },
          items,
          subtotal,
          deliveryFee: fee,
          customerFee,
          promo,
          total,
          distanceKm: km,
          address: { text, reference: String(b.address?.reference || ''), lat, lng },
          paymentMethod: 'QR',
          paymentStatus: 'PENDING_QR',
          note: String(b.note || ''),
          status: 'AWAITING_PAYMENT',
          createdAtMs: Date.now(),
        };
        orders.set(id, order);
        console.log(`[local-bridge] Pedido QR creado: ${id} (${rest.name}) Total Bs ${total}`);
        return sendJson(res, 200, { ok: true, id });
      }
      case 'accept': {
        const o = orders.get(orderId);
        if (!o || o.status !== 'PLACED') return sendJson(res, 400, { ok: false, error: 'Pedido ya tomado.' });
        o.status = 'ACCEPTED';
        o.driverId = 'local-drv-1';
        o.driverName = 'Repartidor Prueba';
        o.driverPhone = '+591 70000001';
        o.driverLoc = { ...o.restaurantLoc, at: Date.now() };
        console.log(`[local-bridge] Pedido aceptado por repartidor: ${orderId}`);
        return sendJson(res, 200, { ok: true });
      }
      case 'pickup': {
        const o = orders.get(orderId);
        if (!o || o.status !== 'ACCEPTED') return sendJson(res, 400, { ok: false, error: 'No listo para recoger.' });
        o.status = 'PICKED_UP';
        console.log(`[local-bridge] Pedido recogido del local: ${orderId}`);
        return sendJson(res, 200, { ok: true });
      }
      case 'deliver': {
        const o = orders.get(orderId);
        if (!o || o.status !== 'PICKED_UP') return sendJson(res, 400, { ok: false, error: 'Marca recogido primero.' });
        o.status = 'DELIVERED';
        console.log(`[local-bridge] Pedido entregado: ${orderId} · Pagar Bs ${o.customerFee} al QR del repartidor`);
        return sendJson(res, 200, { ok: true });
      }
      case 'location': {
        const o = orders.get(orderId);
        if (!o) return sendJson(res, 404, { ok: false, error: 'Sin pedido.' });
        o.driverLoc = { lat: Number(b.lat), lng: Number(b.lng), at: Date.now() };
        return sendJson(res, 200, { ok: true });
      }
      case 'tip': {
        const o = orders.get(orderId);
        const amt = Number(b.amount) || 0;
        if (!o || o.status !== 'PLACED') return sendJson(res, 400, { ok: false, error: 'No se puede subir ahora.' });
        o.tip = (o.tip || 0) + amt;
        o.deliveryFee += amt;
        o.customerFee += amt;
        o.total += amt;
        return sendJson(res, 200, { ok: true });
      }
      case 'cancel': {
        const o = orders.get(orderId);
        if (!o) return sendJson(res, 404, { ok: false, error: 'No encontrado.' });
        o.status = 'CANCELLED';
        return sendJson(res, 200, { ok: true });
      }
      default:
        return sendJson(res, 400, { ok: false, error: 'Acción inválida.' });
    }
  }

  if (req.method === 'POST' && url.pathname === '/submit-payment') {
    const b = await readJson(req);
    const o = orders.get(String(b.orderId || ''));
    if (!o) return sendJson(res, 404, { ok: false, error: 'Pedido no encontrado.' });
    o.paymentStatus = 'VERIFYING';
    console.log(`[local-bridge] Comprobante QR subido para ${o.id} — esperando aprobación`);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'POST' && url.pathname === '/approve-qr') {
    const b = await readJson(req);
    const o = orders.get(String(b.orderId || ''));
    if (!o) return sendJson(res, 404, { ok: false, error: 'Pedido no encontrado.' });
    o.paymentStatus = 'PAID';
    o.status = 'PLACED';
    console.log(`[local-bridge] Pago QR APROBADO para ${o.id} -> visible para repartidor`);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'POST' && url.pathname === '/driver-qr') {
    const b = await readJson(req);
    driverQr = String(b.qr || '');
    console.log(`[local-bridge] QR personal del repartidor guardado (${driverQr.length} chars)`);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'GET' && url.pathname === '/api/local-errands') {
    const all = [...errands.values()];
    const activeErrand = all.find((e) => !['DELIVERED', 'CANCELLED'].includes(e.status)) || null;
    const openErrands = all
      .filter((e) => e.status === 'SEARCHING_DRIVER')
      .map((e) => ({
        id: e.id,
        category: e.category,
        categoryLabel: e.categoryLabel,
        description: e.description,
        storeName: e.storePlace?.name || 'Donde quede más cerca',
        isOpenLocation: e.storePlace?.isOpenLocation === true,
        deliveryName: e.deliveryPlace?.name || 'Entrega',
        baseFeeBs: e.baseFeeBs,
        passengerName: e.passengerName,
        estimatedBudgetBs: e.estimatedBudgetBs,
        createdAtMs: e.createdAtMs,
      }));
    const msgs = activeErrand ? (errandMessages.get(activeErrand.id) || []) : [];
    return sendJson(res, 200, {
      ok: true,
      activeErrand,
      driverErrand: activeErrand && activeErrand.driverId ? activeErrand : null,
      openErrands,
      errandMessages: msgs,
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/local-errands') {
    const b = await readJson(req);
    const act = String(b.action || '');
    const id = String(b.errandId || '');
    const now = Date.now();
    if (act === 'create') {
      const eid = `local-err-${now}`;
      const ord = {
        id: eid,
        category: b.category || 'SHOPPING',
        categoryLabel: b.category === 'PICKUP_DROP' ? 'Recoger o enviar' : b.category === 'CUSTOM' ? 'Otro mandado' : 'Comprar algo',
        description: String(b.description || ''),
        estimatedBudgetBs: b.estimatedBudgetBs || null,
        storePlace: b.storePlace || { name: 'Donde quede más cerca', isOpenLocation: true },
        deliveryPlace: b.deliveryPlace || { name: 'Tu ubicación', lat: -11.0061, lng: -66.0747 },
        passengerId: 'local-pax',
        passengerName: 'Pasajero Local',
        driverId: '',
        driverName: '',
        driverPayoutQr: '',
        status: 'SEARCHING_DRIVER',
        fares: { baseBs: 12, includedKm: 2, perKmExtraBs: 2, freeWaitMin: 5, waitPerMinBs: 0.5, maxWaitFeeBs: 30, commissionBs: 1 },
        baseFeeBs: 12,
        routeKm: 0,
        distanceFeeBs: 0,
        waitMinutes: 0,
        waitFeeBs: 0,
        currentTotalBs: 12,
        extraToCollectBs: 0,
        createdAtMs: now,
      };
      errands.set(eid, ord);
      errandMessages.set(eid, []);
      return sendJson(res, 200, { ok: true, order: ord });
    }
    const o = errands.get(id);
    if (!o) return sendJson(res, 404, { ok: false, error: 'Mandado no encontrado.' });
    if (act === 'accept') {
      if (!driverQr) return sendJson(res, 409, { ok: false, error: 'NEED_QR: Guarda tu QR personal primero.' });
      o.driverId = 'local-drv';
      o.driverName = 'Conductor Local';
      o.driverPayoutQr = driverQr;
      o.status = 'AWAITING_BASE_QR';
      return sendJson(res, 200, { ok: true, order: o });
    }
    if (act === 'submit_base_receipt') {
      o.baseReceiptImg = String(b.imageData || '');
      o.baseRejectReason = '';
      o.status = 'VERIFYING_BASE';
      return sendJson(res, 200, { ok: true, order: o });
    }
    if (act === 'verify_base_receipt') {
      if (b.approved) {
        o.status = 'GOING_TO_PLACE';
        o.baseRejectReason = '';
      } else {
        o.status = 'AWAITING_BASE_QR';
        o.baseRejectReason = String(b.reason || 'Comprobante rechazado');
      }
      return sendJson(res, 200, { ok: true, order: o });
    }
    if (act === 'mark_at_place') {
      o.status = 'AT_PLACE';
      o.arrivedAtPlaceMs = now;
      return sendJson(res, 200, { ok: true, order: o });
    }
    if (act === 'mark_delivering') {
      o.status = 'DELIVERING';
      return sendJson(res, 200, { ok: true, order: o });
    }
    if (act === 'update_location') {
      o.driverLocation = { lat: Number(b.lat), lng: Number(b.lng) };
      return sendJson(res, 200, { ok: true, order: o });
    }
    if (act === 'complete') {
      o.status = 'DELIVERED';
      return sendJson(res, 200, { ok: true, order: o });
    }
    if (act === 'cancel') {
      o.status = 'CANCELLED';
      return sendJson(res, 200, { ok: true, order: o });
    }
    if (act === 'chat') {
      const list = errandMessages.get(id) || [];
      list.push({ id: `m-${now}`, senderId: b.senderId, senderRole: b.senderRole, type: b.type || 'TEXT', text: b.text || '', imageData: b.imageData || '', createdAtMs: now });
      errandMessages.set(id, list);
      return sendJson(res, 200, { ok: true });
    }
    return sendJson(res, 400, { ok: false, error: 'Acción inválida.' });
  }

  sendJson(res, 404, { ok: false, error: 'Ruta no encontrada' });
});

server.listen(PORT, HOST, () => {
  console.log(`[local-bridge] Servidor local Delivery escuchando en http://${HOST}:${PORT}`);
  void getCatalog();
});
