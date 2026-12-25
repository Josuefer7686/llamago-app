import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { activePlan, dayKey, type Restaurant } from '@/lib/delivery';
import { getRestSession } from '@/lib/restaurantAuth';
import { getDemoOrdersPayload, getDemoReportPayload, isDemoReviewerSession } from '@/lib/restaurantDemo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ACTIVE = ['PLACED', 'ACCEPTED', 'PICKED_UP'];

/**
 * Datos del negocio para su portal.
 *  ?view=orders → pedidos en curso y los de hoy (se consulta cada pocos segundos)
 *  ?days=7|30|90 → informe de ventas (solo lo que se entregó) y resultados de publicidad
 * Del cliente solo se muestra el primer nombre (sin teléfono ni dirección).
 */
export async function GET(req: NextRequest) {
  const s = await getRestSession(req);
  if (!s) return NextResponse.json({ ok: false }, { status: 401 });
  if (isDemoReviewerSession(s.accountId)) {
    if (req.nextUrl.searchParams.get('view') === 'orders') {
      return NextResponse.json(getDemoOrdersPayload());
    }
    return NextResponse.json(getDemoReportPayload(Number(req.nextUrl.searchParams.get('days'))));
  }
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false }, { status: 503 });
  const rid = s.restaurantId;
  // Solo igualdad en la consulta (sin índice compuesto); el resto se filtra aquí
  const snap = await db.collection('delivery_orders').where('restaurantId', '==', rid).get();
  const orders = snap.docs.map((d) => d.data());
  const today = dayKey();

  if (req.nextUrl.searchParams.get('view') === 'orders') {
    const shape = (o: any) => ({
      id: o.id, status: o.status, createdAtMs: o.createdAtMs, customer: String(o.customerName || '').split(' ')[0],
      items: (o.items || []).map((i: any) => ({ name: i.name, qty: i.qty, optionsLabel: i.optionsLabel || '', notes: i.notes || '' })),
      subtotal: o.subtotal, note: o.note || '', paymentMethod: o.paymentMethod, driverName: o.driverName || '', pickedUpAtMs: o.pickedUpAtMs || 0,
    });
    const active = orders.filter((o) => ACTIVE.includes(o.status)).sort((a, b) => b.createdAtMs - a.createdAtMs).map(shape);
    const done = orders.filter((o) => !ACTIVE.includes(o.status) && dayKey(o.createdAtMs) === today).sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 30).map(shape);
    return NextResponse.json({ ok: true, active, today: done });
  }

  const days = [7, 30, 90].includes(Number(req.nextUrl.searchParams.get('days'))) ? Number(req.nextUrl.searchParams.get('days')) : 7;
  const since = Date.now() - days * 86400000;
  const delivered = orders.filter((o) => o.status === 'DELIVERED');
  const inRange = delivered.filter((o) => o.createdAtMs >= since);
  const sum = (arr: any[]) => arr.reduce((t, o) => t + (Number(o.subtotal) || 0), 0);

  const byDayMap = new Map<string, { sales: number; orders: number }>();
  for (let i = days - 1; i >= 0; i--) byDayMap.set(dayKey(Date.now() - i * 86400000), { sales: 0, orders: 0 });
  for (const o of inRange) {
    const e = byDayMap.get(dayKey(o.createdAtMs));
    if (e) { e.sales += Number(o.subtotal) || 0; e.orders += 1; }
  }
  const prod = new Map<string, { name: string; qty: number; sales: number }>();
  for (const o of inRange) for (const i of o.items || []) {
    const e = prod.get(i.itemId || i.name) || { name: i.name, qty: 0, sales: 0 };
    e.qty += Number(i.qty) || 0; e.sales += (Number(i.qty) || 0) * (Number(i.unitPrice) || 0);
    prod.set(i.itemId || i.name, e);
  }
  const [stats, rDoc] = await Promise.all([
    db.collection('restaurant_stats').where('restaurantId', '==', rid).get(),
    db.collection('restaurants').doc(rid).get(),
  ]);
  let views = 0, clicks = 0;
  for (const d of stats.docs) {
    const x = d.data();
    if ((x.day || '') >= dayKey(since)) { views += x.views || 0; clicks += x.clicks || 0; }
  }
  const r = { id: rid, ...rDoc.data() } as Restaurant;
  const todayDone = delivered.filter((o) => dayKey(o.createdAtMs) === today);
  return NextResponse.json({
    ok: true, days,
    today: { sales: sum(todayDone), orders: todayDone.length },
    range: { sales: sum(inRange), orders: inRange.length, avg: inRange.length ? sum(inRange) / inRange.length : 0, cancelled: orders.filter((o) => o.status === 'CANCELLED' && o.createdAtMs >= since).length },
    total: { sales: sum(delivered), orders: delivered.length },
    byDay: [...byDayMap.entries()].map(([day, v]) => ({ day, ...v })),
    top: [...prod.values()].sort((a, b) => b.qty - a.qty).slice(0, 8),
    ads: { views, clicks, adOrders: inRange.filter((o) => o.adRef).length },
    plan: activePlan(r), planUntilMs: r.planUntilMs || 0,
  });
}
