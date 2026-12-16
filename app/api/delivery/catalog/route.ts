import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { isBusinessOpenNow } from '@/lib/businessHours';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Catálogo público de Delivery (solo lectura): negocios activos y productos disponibles.
 * Permite que la app nativa y la web muestren el catálogo real al instante sin esperar auth.
 */
export async function GET() {
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ ok: true, restaurants: [], menu: [] });
  }
  try {
    const [restSnap, menuSnap] = await Promise.all([
      db.collection('restaurants').get(),
      db.collection('menu_items').get(),
    ]);

    const restaurants = restSnap.docs
      .map((d): Record<string, any> => ({ id: d.id, ...(d.data() as Record<string, any>) }))
      .filter((r) => r.active !== false)
      .map((r) => ({
        id: r.id,
        name: String(r.name || 'Negocio'),
        description: String(r.description || ''),
        category: String(r.category || 'Comida'),
        coverUrl: String(r.coverUrl || ''),
        address: String(r.address || 'Riberalta'),
        phone: String(r.phone || ''),
        hours: String(r.hours || ''),
        lat: Number(r.lat) || -11.0061,
        lng: Number(r.lng) || -66.0747,
        open: isBusinessOpenNow(String(r.hours || ''), r.open !== false),
        active: true,
        prepMinutes: Number(r.prepMinutes) || 20,
        kind: String(r.kind || 'RESTAURANT'),
        minOrder: Number(r.minOrder) || 0,
        rating: typeof r.rating === 'number' ? r.rating : null,
        plan: String(r.plan || ''),
        planUntilMs: Number(r.planUntilMs) || 0,
        adHeadline: String(r.adHeadline || ''),
      }));

    const activeIds = new Set(restaurants.map((r) => r.id));
    const menu = menuSnap.docs
      .map((d): Record<string, any> => ({ id: d.id, ...(d.data() as Record<string, any>) }))
      .filter((m) => m.available !== false && activeIds.has(String(m.restaurantId || '')))
      .map((m) => ({
        id: m.id,
        restaurantId: String(m.restaurantId || ''),
        name: String(m.name || 'Producto'),
        description: String(m.description || ''),
        price: Number(m.price) || 0,
        photo: String(m.photo || ''),
        category: String(m.category || 'Menú'),
        available: true,
        sizes: Array.isArray(m.sizes) ? m.sizes : [],
        extras: Array.isArray(m.extras) ? m.extras : [],
        sauces: Array.isArray(m.sauces) ? m.sauces : [],
      }));

    return NextResponse.json(
      { ok: true, restaurants, menu },
      { headers: { 'Cache-Control': 'public, s-maxage=45, stale-while-revalidate=120' } },
    );
  } catch {
    return NextResponse.json({ ok: true, restaurants: [], menu: [] });
  }
}
