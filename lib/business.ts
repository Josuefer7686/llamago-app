/**
 * Portal de negocios (restaurantes, tiendas, farmacias…): tipos y reglas compartidas
 * entre el portal `/restaurante`, el servidor y el panel de administración.
 */
import type { PlaceKind } from '@/lib/delivery';

export interface BusinessType {
  id: string;
  label: string;
  emoji: string;
  /** Cómo se muestra en la app del cliente: comida preparada o productos de estante */
  kind: PlaceKind;
  /** Palabra para sus productos */
  thing: string;
  /** Sugerencias de categoría para sus productos */
  suggest: string[];
}

export const BUSINESS_TYPES: BusinessType[] = [
  { id: 'restaurante', label: 'Restaurante', emoji: '🍽️', kind: 'RESTAURANT', thing: 'plato', suggest: ['Platos', 'Almuerzos', 'Bebidas', 'Postres'] },
  { id: 'pollos', label: 'Pollería / Parrilla', emoji: '🍗', kind: 'RESTAURANT', thing: 'plato', suggest: ['Pollo', 'Parrillada', 'Acompañamientos', 'Bebidas'] },
  { id: 'hamburguesas', label: 'Hamburguesas / Pizza', emoji: '🍔', kind: 'RESTAURANT', thing: 'plato', suggest: ['Hamburguesas', 'Pizzas', 'Combos', 'Bebidas'] },
  { id: 'salteñas', label: 'Salteñas / Panadería', emoji: '🥟', kind: 'RESTAURANT', thing: 'producto', suggest: ['Salteñas', 'Pan', 'Pasteles', 'Bebidas'] },
  { id: 'heladeria', label: 'Heladería / Postres', emoji: '🍨', kind: 'RESTAURANT', thing: 'producto', suggest: ['Helados', 'Postres', 'Bebidas'] },
  { id: 'tienda', label: 'Tienda', emoji: '🛒', kind: 'STORE', thing: 'producto', suggest: ['Abarrotes', 'Bebidas', 'Snacks', 'Limpieza'] },
  { id: 'pulperia', label: 'Pulpería / Minimarket', emoji: '🏪', kind: 'STORE', thing: 'producto', suggest: ['Abarrotes', 'Bebidas', 'Snacks', 'Lácteos'] },
  { id: 'farmacia', label: 'Farmacia', emoji: '💊', kind: 'STORE', thing: 'producto', suggest: ['Medicamentos', 'Cuidado personal', 'Bebé', 'Primeros auxilios'] },
  { id: 'licoreria', label: 'Licorería / Bebidas', emoji: '🍺', kind: 'STORE', thing: 'producto', suggest: ['Cervezas', 'Vinos', 'Singani', 'Hielo y mezclas'] },
  { id: 'otro', label: 'Otro negocio', emoji: '✨', kind: 'STORE', thing: 'producto', suggest: ['Productos', 'Ofertas'] },
];

export const businessType = (id?: string) => BUSINESS_TYPES.find((t) => t.id === id) ?? BUSINESS_TYPES[0];

/** Estado del registro de un negocio. Sin dato (negocios anteriores) = ya aprobado. */
export type BusinessStatus = 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED';

/** Qué foto es: cover = el local por fuera (se ve en la lista), logo = logo o letrero con el nombre. */
export type PhotoField = 'cover' | 'logo';
export const PHOTO_FIELDS: PhotoField[] = ['cover', 'logo'];
export type PhotoState = 'ORIGINAL' | 'ENHANCED';

/** Teléfono boliviano de celular: 8 dígitos que empiezan con 6 o 7 (acepta +591). */
export function normalizePhone(raw: unknown): string | null {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (d.startsWith('591') && d.length === 11) d = d.slice(3);
  return /^[67]\d{7}$/.test(d) ? d : null;
}

/** Enlace de una imagen guardada por el servidor (ver /api/img). `v` renueva la caché al cambiar la foto. */
export const imageUrl = (key: string, v: number) => `/api/img/${key}?v=${v}`;
export const restaurantImageKey = (restaurantId: string, field: PhotoField) => `r_${restaurantId}_${field}`;
export const itemImageKey = (itemId: string) => `i_${itemId}`;

/** Lo que falta para poder enviar el negocio a revisión (vacío = listo). */
export function missingForSubmit(r: {
  name?: string; lat?: number; lng?: number; coverUrl?: string; logoUrl?: string; address?: string;
}, itemCount: number): string[] {
  const out: string[] = [];
  if (!r.name || r.name.trim().length < 2) out.push('el nombre del negocio');
  if (!r.lat || !r.lng) out.push('la ubicación de tu local');
  if (!r.address) out.push('la dirección o referencia');
  if (!r.coverUrl) out.push('la foto de tu local por fuera');
  if (!r.logoUrl) out.push('tu logo (o una foto de tu letrero)');
  if (itemCount < 1) out.push('al menos 1 producto');
  return out;
}
