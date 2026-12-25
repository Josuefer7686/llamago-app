import type { AdPlan, ItemOption, MenuItem, OrderStatus, Restaurant } from '@/lib/delivery';

export type BusinessUiKind = 'restaurant' | 'store';

export type PortalRestaurant = Restaurant & {
  status?: 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED';
  businessType?: string;
  businessLabel?: string;
  rejectReason?: string;
  ownerName?: string;
  customCategories?: string[];
  photoStates?: { cover?: string; logo?: string };
};

export type PortalItem = MenuItem & { photoState?: string };

export interface PortalMeData {
  owner: { name: string; phone: string };
  restaurant: PortalRestaurant;
  items: PortalItem[];
}

export interface PortalOrder {
  id: string;
  status: OrderStatus;
  createdAtMs: number;
  customer: string;
  subtotal: number;
  note: string;
  paymentMethod: string;
  driverName: string;
  pickedUpAtMs?: number;
  items: { name: string; qty: number; optionsLabel: string; notes: string }[];
}

export interface EarningsReport {
  days: number;
  today: { sales: number; orders: number };
  range: { sales: number; orders: number; avg: number; cancelled: number };
  total: { sales: number; orders: number };
  byDay: { day: string; sales: number; orders: number }[];
  top: { name: string; qty: number; sales: number }[];
  ads: { views: number; clicks: number; adOrders: number };
  plan: AdPlan | null;
  planUntilMs: number;
}

export type TabId = 'home' | 'products' | 'earnings' | 'business';

export const BUSINESS_UI_PRESETS: Record<
  BusinessUiKind,
  {
    label: string;
    apiBusinessType: string;
    itemLabel: string;
    itemPlaceholder: string;
    descPlaceholder: string;
    titleLabel: string;
    addLabel: string;
    categories: string[];
    defaultCategory: string;
  }
> = {
  restaurant: {
    label: 'Restaurante',
    apiBusinessType: 'restaurante',
    itemLabel: 'plato',
    itemPlaceholder: 'Ej: Pollo a la broaster',
    descPlaceholder: 'Ej: Viene con arroz, papa frita y llajua',
    titleLabel: 'Título del plato o producto',
    addLabel: 'Agregar plato',
    categories: ['Platos', 'Bebidas', 'Combos', 'Postres', 'Desayunos', 'Entradas'],
    defaultCategory: 'Platos',
  },
  store: {
    label: 'Tienda',
    apiBusinessType: 'tienda',
    itemLabel: 'producto',
    itemPlaceholder: 'Ej: Aceite fino 1 litro',
    descPlaceholder: 'Ej: Marca, tamaño o presentación',
    titleLabel: 'Nombre del producto',
    addLabel: 'Agregar producto',
    categories: ['Abarrotes', 'Bebidas', 'Snacks', 'Lácteos', 'Limpieza', 'Hogar', 'Farmacia', 'Mascotas'],
    defaultCategory: 'Abarrotes',
  },
};

export function uiKindOf(r?: Pick<PortalRestaurant, 'kind' | 'businessType'> | null): BusinessUiKind {
  if (!r) return 'restaurant';
  if (r.kind === 'STORE') return 'store';
  if (['tienda', 'pulperia', 'farmacia', 'licoreria', 'otro'].includes(r.businessType || '')) {
    return 'store';
  }
  return 'restaurant';
}

export function shortOrderCode(id: string): string {
  const clean = id.replace(/[^a-zA-Z0-9]/g, '');
  return `#${clean.slice(-4).toUpperCase() || '0000'}`;
}

export function formatAgo(ms: number): string {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (m < 1) return 'ahora';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} h` : `${Math.floor(h / 24)} d`;
}

export function fmtBs(n: number): string {
  const safe = Number.isFinite(n) ? n : 0;
  return `Bs ${Number.isInteger(safe) ? safe.toLocaleString('es-BO') : safe.toFixed(2).replace('.', ',')}`;
}

export class PortalAuthError extends Error {}

export async function negociosApi(path: string, body?: unknown): Promise<any> {
  const res = await fetch(path, {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && path !== '/api/restaurant/auth') {
    throw new PortalAuthError('Sesión expirada');
  }
  return res.json().catch(() => ({
    ok: false,
    error: 'No pudimos conectar con el servidor. Revisa tu internet.',
  }));
}

export type { ItemOption };
