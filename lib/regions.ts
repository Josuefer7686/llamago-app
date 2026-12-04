/**
 * Regiones donde opera LlamaGO. La app detecta en cuál está el teléfono con el GPS
 * (`regionAt`) y se guarda en el celular (`store.regionId`) para que el mapa abra en el lugar correcto.
 * Para sumar una ciudad: agregar una fila aquí (centro y radio en km).
 */
export type RegionId = 'RIBERALTA' | 'SANTA_CRUZ';

export interface Region {
  id: RegionId;
  /** Como se muestra arriba en el inicio */
  name: string;
  center: { lat: number; lng: number };
  /** Todo lo que cae a menos de estos km del centro se considera de esta región */
  radiusKm: number;
}

export const REGIONS: Record<RegionId, Region> = {
  // Riberalta y alrededores (llega hasta Guayaramerín)
  RIBERALTA: { id: 'RIBERALTA', name: 'Riberalta', center: { lat: -11.0061, lng: -66.0747 }, radiusKm: 120 },
  // Santa Cruz de la Sierra y su área metropolitana (Warnes, Cotoca, La Guardia, Montero…)
  SANTA_CRUZ: { id: 'SANTA_CRUZ', name: 'Santa Cruz', center: { lat: -17.7834, lng: -63.1821 }, radiusKm: 60 },
};

export const DEFAULT_REGION: RegionId = 'RIBERALTA';

const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

/** ¿En qué región cae este punto? `null` si está fuera de todas (se queda con la última conocida). */
export function regionAt(lat: number, lng: number): RegionId | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  let best: RegionId | null = null, bestD = Infinity;
  for (const r of Object.values(REGIONS)) {
    const d = km(r.center, { lat, lng });
    if (d <= r.radiusKm && d < bestD) { best = r.id; bestD = d; }
  }
  return best;
}

export const regionOf = (id: string | undefined | null): Region => REGIONS[(id as RegionId)] ?? REGIONS[DEFAULT_REGION];
