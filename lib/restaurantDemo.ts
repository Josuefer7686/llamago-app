import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import { dayKey } from '@/lib/delivery';

/**
 * Cuenta de demostración EXCLUSIVA para el revisor de Google Play Console.
 * No toca Firestore real, no aparece en la app de clientes y no afecta a ningún usuario real.
 */
export const DEMO_ACCOUNT_ID = 'demo_google_reviewer';
export const DEMO_RESTAURANT_ID = 'rest-demo-google-play';
export const DEMO_PHONE = '70000001';
const DEMO_PASSWORD = process.env.GOOGLE_REVIEWER_PASSWORD || 'GooglePlay2026';

export function isDemoReviewerSession(accountId?: string | null): boolean {
  return accountId === DEMO_ACCOUNT_ID;
}

export function checkDemoReviewerLogin(phone: string, password: string): boolean {
  if (phone !== DEMO_PHONE) return false;
  const a = Buffer.from(password);
  const b = Buffer.from(DEMO_PASSWORD);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function getDemoMePayload() {
  const now = Date.now();
  return {
    ok: true,
    owner: { name: 'Revisor Google Play', phone: DEMO_PHONE },
    restaurant: {
      id: DEMO_RESTAURANT_ID,
      name: 'Tiendita Demo Google Play',
      description: 'Cuenta de prueba exclusiva para revisión: bebidas, snacks y combos.',
      category: 'Bebidas',
      kind: 'STORE',
      businessType: 'tienda',
      coverUrl: '',
      logoUrl: '/logo.png',
      address: 'Av. Principal #100, Riberalta (Demo)',
      lat: -11.0061,
      lng: -66.0747,
      phone: DEMO_PHONE,
      hours: '08:00 a 22:00',
      open: true,
      active: true,
      prepMinutes: 10,
      minOrder: 0,
      rating: 5,
      status: 'APPROVED',
      ownerName: 'Revisor Google Play',
      customCategories: ['Bebidas Frías', 'Combos Demo'],
      createdAtMs: now - 30 * 86400000,
    },
    items: [
      {
        id: 'demo-item-1',
        restaurantId: DEMO_RESTAURANT_ID,
        name: 'Coca-Cola 2 Litros',
        description: 'Bien fría, ideal para compartir.',
        price: 15,
        photo: '',
        category: 'Bebidas Frías',
        available: true,
        sizes: [],
        extras: [],
        sauces: [],
      },
      {
        id: 'demo-item-2',
        restaurantId: DEMO_RESTAURANT_ID,
        name: 'Pack Coca-Cola × 6',
        description: 'Seis botellas personales heladas.',
        price: 36,
        photo: '',
        category: 'Combos Demo',
        available: true,
        sizes: [],
        extras: [],
        sauces: [],
      },
      {
        id: 'demo-item-3',
        restaurantId: DEMO_RESTAURANT_ID,
        name: 'Papas fritas clásicas',
        description: 'Bolsa grande crocante para picar.',
        price: 12,
        photo: '',
        category: 'Snacks',
        available: true,
        sizes: [],
        extras: [],
        sauces: [],
      },
      {
        id: 'demo-item-4',
        restaurantId: DEMO_RESTAURANT_ID,
        name: 'Agua mineral 2L',
        description: 'Sin gas, temperatura fresca.',
        price: 8,
        photo: '',
        category: 'Bebidas Frías',
        available: false,
        sizes: [],
        extras: [],
        sauces: [],
      },
    ],
  };
}

export function getDemoOrdersPayload() {
  const now = Date.now();
  return {
    ok: true,
    active: [
      {
        id: 'demo-order-142',
        status: 'PLACED',
        createdAtMs: now - 2 * 60000,
        customer: 'Carlos',
        subtotal: 30,
        note: 'Bien frías, por favor.',
        paymentMethod: 'QR',
        driverName: '',
        items: [
          { name: 'Coca-Cola 2 Litros', qty: 2, optionsLabel: '', notes: '' },
        ],
      },
      {
        id: 'demo-order-141',
        status: 'PICKED_UP',
        createdAtMs: now - 14 * 60000,
        customer: 'Ana',
        subtotal: 48,
        note: '',
        paymentMethod: 'QR',
        driverName: 'Luis',
        pickedUpAtMs: now - 4 * 60000,
        items: [
          { name: 'Pack Coca-Cola × 6', qty: 1, optionsLabel: '', notes: '' },
          { name: 'Papas fritas clásicas', qty: 1, optionsLabel: '', notes: '' },
        ],
      },
    ],
    today: [
      {
        id: 'demo-order-140',
        status: 'DELIVERED',
        createdAtMs: now - 2 * 3600000,
        customer: 'Diego',
        subtotal: 36,
        note: '',
        paymentMethod: 'QR',
        driverName: 'Mario',
        items: [{ name: 'Pack Coca-Cola × 6', qty: 1, optionsLabel: '', notes: '' }],
      },
      {
        id: 'demo-order-139',
        status: 'DELIVERED',
        createdAtMs: now - 4 * 3600000,
        customer: 'Lucía',
        subtotal: 27,
        note: '',
        paymentMethod: 'QR',
        driverName: 'Luis',
        items: [
          { name: 'Coca-Cola 2 Litros', qty: 1, optionsLabel: '', notes: '' },
          { name: 'Papas fritas clásicas', qty: 1, optionsLabel: '', notes: '' },
        ],
      },
    ],
  };
}

export function getDemoReportPayload(days: number) {
  const safeDays = [7, 30, 90].includes(days) ? days : 7;
  const mult = safeDays === 7 ? 1 : safeDays === 30 ? 4 : 11;
  const byDay = Array.from({ length: safeDays }, (_, i) => {
    const day = dayKey(Date.now() - (safeDays - 1 - i) * 86400000);
    const sales = 90 + ((i * 53) % 190);
    return { day, sales, orders: Math.max(2, Math.round(sales / 35)) };
  });
  const totalSales = byDay.reduce((s, d) => s + d.sales, 0);
  const totalOrders = byDay.reduce((s, d) => s + d.orders, 0);
  return {
    ok: true,
    days: safeDays,
    today: { sales: 185, orders: 6 },
    range: {
      sales: totalSales,
      orders: totalOrders,
      avg: totalOrders ? totalSales / totalOrders : 0,
      cancelled: 0,
    },
    total: { sales: 1420 * mult, orders: 38 * mult },
    byDay,
    top: [
      { name: 'Coca-Cola 2 Litros', qty: 22 * mult, sales: 330 * mult },
      { name: 'Pack Coca-Cola × 6', qty: 14 * mult, sales: 504 * mult },
      { name: 'Papas fritas clásicas', qty: 18 * mult, sales: 216 * mult },
    ],
    ads: { views: 120 * mult, clicks: 34 * mult, adOrders: 8 * mult },
    plan: null,
    planUntilMs: 0,
  };
}
