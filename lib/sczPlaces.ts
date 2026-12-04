/**
 * Buscador de lugares de SANTA CRUZ (OpenStreetMap, `public/places/santa-cruz.json`; se arma con
 * `node scripts/import-osm-santa-cruz.mjs`). Son decenas de miles de lugares, y muchos se repiten
 * (cientos de "Banco Ganadero", miles de cajeros), así que el orden es:
 *   1) que el nombre coincida mejor con lo escrito, y dentro de eso
 *   2) los MÁS CERCANOS a donde está la persona (o al centro del mapa si no hay GPS).
 * Cada resultado muestra la calle o el barrio y la distancia para poder distinguirlos.
 */
import type { DestinationCategory, DestinationOption } from '@/services/mockData';

type Row = [name: string, kind: number, lat: number, lng: number, rank: number, addr: string];
interface Raw { kinds: [string, string][]; places: Row[] }

export interface SczIndex {
  rows: Row[];
  kinds: [string, string][];
  /** nombre, y "tipo + calle/barrio" ya sin tildes ni mayúsculas */
  nameF: string[];
  extraF: string[];
}

export const fold = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[.,;:()"']/g, ' ').replace(/\s+/g, ' ').trim();

/** Abreviaturas que la gente escribe ("av. banzer") */
const ABBR: Record<string, string> = { av: 'avenida', avda: 'avenida', ave: 'avenida', dr: 'doctor', dra: 'doctora', hosp: 'hospital', mcdo: 'mercado', c: 'calle' };
const expand = (q: string) => q.split(' ').map((w) => ABBR[w] ?? w).join(' ');

/** Lugares que la gente busca mucho: pesan más que un local cualquiera a igual distancia */
const LANDMARK = new Set(['Aeropuerto', 'Terminal', 'Hospital', 'Universidad', 'Estadio', 'Mercado', 'Parque', 'Monumento', 'Lugar turístico', 'Museo', 'Cine', 'Supermercado', 'Alcaldía', 'Policía', 'Puerto']);

let index: SczIndex | null = null;
let inflight: Promise<SczIndex | null> | null = null;

export function loadScz(): Promise<SczIndex | null> {
  if (index) return Promise.resolve(index);
  inflight ??= fetch('/places/santa-cruz.json')
    .then((r) => (r.ok ? (r.json() as Promise<Raw>) : Promise.reject(new Error('sin lugares'))))
    .then((raw) => {
      const rows = raw.places;
      index = {
        rows, kinds: raw.kinds,
        nameF: rows.map((r) => fold(r[0])),
        extraF: rows.map((r) => fold(`${raw.kinds[r[1]]?.[1] ?? ''} ${r[5] ?? ''}`)),
      };
      return index;
    })
    .catch(() => null)
    .finally(() => { inflight = null; });
  return inflight;
}

export const sczLoaded = () => index;

const km = (aLat: number, aLng: number, bLat: number, bLng: number) => {
  const dLat = (bLat - aLat) * 111.32, dLng = (bLng - aLng) * 111.32 * Math.cos((aLat * Math.PI) / 180);
  return Math.hypot(dLat, dLng);
};
const fmtKm = (d: number) => (d < 1 ? `${Math.max(50, Math.round(d * 10) * 100)} m` : `${d.toFixed(d < 10 ? 1 : 0).replace('.', ',')} km`);

/** 0 = el nombre empieza con lo escrito · 1 = alguna palabra empieza · 2 = lo contiene · 3 = coincide por tipo/calle/barrio · -1 = no */
function textScore(name: string, extra: string, tokens: string[], whole: string): number {
  if (name.startsWith(whole)) return 0;
  const words = name.split(/\s+/);
  let all = true, wordStart = true;
  for (const t of tokens) {
    if (!name.includes(t)) { all = false; break; }
    if (!words.some((w) => w.startsWith(t))) wordStart = false;
  }
  if (all) return wordStart ? 1 : 2;
  // lo que no está en el nombre puede estar en el tipo, la calle o el barrio ("farmacia equipetrol")
  const hay = `${name} ${extra}`;
  return tokens.every((t) => hay.includes(t)) ? 3 : -1;
}

export function searchScz(
  idx: SczIndex | null,
  query: string,
  me: { lat: number; lng: number } | null | undefined,
  centerFallback: { lat: number; lng: number },
  limit = 8,
): DestinationOption[] {
  const whole = expand(fold(query));
  if (!idx || whole.length < 2) return [];
  const tokens = whole.split(/\s+/).filter(Boolean);
  const from = me ?? centerFallback;
  const hits: { i: number; g: number; d: number }[] = [];
  for (let i = 0; i < idx.rows.length; i++) {
    const s = textScore(idx.nameF[i], idx.extraF[i], tokens, whole);
    if (s < 0) continue;
    const r = idx.rows[i];
    const d = km(from.lat, from.lng, r[2], r[3]);
    hits.push({ i, g: s <= 1 ? 0 : s === 2 ? 1 : 2, d: LANDMARK.has(idx.kinds[r[1]]?.[1]) && r[4] === 1 ? d * 0.4 : d });
  }
  // mejor coincidencia primero; empatadas, la más cercana (un banco a 300 m le gana a otro a 15 km)
  hits.sort((a, b) => a.g - b.g || a.d - b.d || idx.rows[a.i][4] - idx.rows[b.i][4]);
  // Evita 8 filas idénticas del mismo lugar pegadas: máximo 1 por nombre+calle
  const seen = new Set<string>();
  const out: DestinationOption[] = [];
  for (const h of hits) {
    const r = idx.rows[h.i];
    const key = `${idx.nameF[h.i]}|${fold(r[5])}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const [cat, kind] = idx.kinds[r[1]] ?? ['otro', 'Lugar'];
    out.push({
      id: `scz-${h.i}`,
      name: r[0],
      address: [kind, r[5], me ? `a ${fmtKm(km(from.lat, from.lng, r[2], r[3]))}` : ''].filter(Boolean).join(' · '),
      lat: r[2], lng: r[3],
      category: cat as DestinationCategory,
      rank: r[4],
      kind,
    });
    if (out.length >= limit) break;
  }
  return out;
}
