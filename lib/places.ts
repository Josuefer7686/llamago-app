import type { DestinationCategory, DestinationOption } from '@/services/mockData';

/** Lugar agregado por el admin (colección `places`, solo la escribe el servidor). */
export interface Place {
  id: string;
  name: string;
  category: DestinationCategory;
  /** Texto del tipo: "Farmacia", "Restaurante", "Calle"… */
  kind?: string;
  /** De dónde salió: agregado a mano, OpenStreetMap u Overture */
  source?: 'admin' | 'osm' | 'ovt';
  /** 0-1 local, 2 barrio, 3 calle (los menores salen primero en el buscador) */
  rank?: number;
  address: string;
  lat: number;
  lng: number;
  aliases: string[];
  active: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export const PLACE_CATEGORIES: { id: DestinationCategory; label: string }[] = [
  { id: 'salud', label: 'Salud y farmacias' },
  { id: 'mercado', label: 'Mercados y tiendas' },
  { id: 'servicio', label: 'Servicios y talleres' },
  { id: 'banco', label: 'Bancos' },
  { id: 'educacion', label: 'Colegios y universidades' },
  { id: 'hotel', label: 'Hoteles y alojamientos' },
  { id: 'transporte', label: 'Transporte' },
  { id: 'plaza', label: 'Plazas y parques' },
  { id: 'deporte', label: 'Deporte' },
  { id: 'otro', label: 'Otro' },
];

/** Zona válida: norte del Beni (Riberalta, Guayaramerín y alrededores). */
export const inServiceArea = (lat: number, lng: number) => lat > -12.2 && lat < -10.2 && lng > -67.2 && lng < -65.0;

export const placeToDestination = (p: Place): DestinationOption => ({
  id: `pl-${p.id}`,
  name: p.name,
  address: p.address || `${p.kind || 'Lugar'} · Riberalta`,
  lat: p.lat,
  lng: p.lng,
  category: p.category,
  aliases: [...(p.aliases || []), ...(p.kind ? [p.kind] : [])],
  // lo agregado a mano va primero; luego locales, barrios y calles
  rank: p.source === 'admin' || !p.source ? 0 : p.rank ?? 1,
  kind: p.kind,
});

/** Documento único con todos los lugares (una sola lectura para la app). */
export const PLACES_DOC = 'system_config/places';
