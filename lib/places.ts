import type { DestinationCategory, DestinationOption } from '@/services/mockData';

/** Lugar agregado por el admin (colección `places`, solo la escribe el servidor). */
export interface Place {
  id: string;
  name: string;
  category: DestinationCategory;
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
  address: p.address || 'Riberalta',
  lat: p.lat,
  lng: p.lng,
  category: p.category,
  aliases: p.aliases,
  rank: 0,
});

/** Local o calle importado de OpenStreetMap (public/places-osm.json). */
export interface OsmPlace { n: string; c: DestinationCategory; k: string; lat: number; lng: number; r: number }

export const osmToDestination = (p: OsmPlace, i: number): DestinationOption => ({
  id: `osm-${i}`,
  name: p.n,
  address: `${p.k} · Riberalta`,
  lat: p.lat,
  lng: p.lng,
  category: p.c,
  aliases: [p.k],
  rank: p.r,
});
