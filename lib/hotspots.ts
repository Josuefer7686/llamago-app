/**
 * ZONAS CALIENTES ("de caza"): dónde se piden más viajes, sobre todo A ESTA HORA.
 *
 * Se divide la ciudad en cuadros de ~330 m. Cada pedido de los últimos días suma puntos a su cuadro:
 *   · más puntos si fue a la misma hora del día (±1 h) y aún más si fue el mismo día de la semana,
 *   · los pedidos viejos pesan menos (pierden la mitad del peso cada 14 días).
 * Los cuadros con más puntos son las zonas calientes. El centro de la zona es el promedio real de los pedidos.
 */

export interface DemandPoint { lat: number; lng: number; ms: number; kind: 'ride' | 'delivery' }

export interface Hotspot {
  id: string;
  lat: number;
  lng: number;
  /** 0–100: qué tan caliente está comparada con la más caliente */
  heat: number;
  score: number;
  /** pedidos en total en esta zona (en el periodo) */
  total: number;
  /** pedidos en esta zona a esta hora (±1 h) */
  atThisHour: number;
  /** nombre de un lugar conocido cerca, para que se entienda dónde es */
  name?: string;
  /** true si es una zona típica sugerida (todavía no hay datos suficientes) */
  suggested?: boolean;
}

export const CELL_DEG = 0.003; // ≈ 330 m en Riberalta
const HALF_LIFE_DAYS = 14;

/** Hora y día de la semana en Bolivia (UTC−4). */
export const boliviaParts = (ms: number) => { const d = new Date(ms - 4 * 3600_000); return { hour: d.getUTCHours(), dow: d.getUTCDay() }; };
const hourGap = (a: number, b: number) => { const d = Math.abs(a - b) % 24; return Math.min(d, 24 - d); };

export function computeHotspots(points: DemandPoint[], now: number, opts: { hour?: number | null; limit?: number } = {}): Hotspot[] {
  const { hour: nowHour, dow: nowDow } = boliviaParts(now);
  const hour = opts.hour === undefined ? nowHour : opts.hour; // null = todas las horas
  const cells = new Map<string, { s: number; n: number; h: number; lat: number; lng: number; w: number }>();
  for (const p of points) {
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue;
    const ageDays = Math.max(0, (now - p.ms) / 86_400_000);
    const { hour: ph, dow: pd } = boliviaParts(p.ms);
    const sameHour = hour == null || hourGap(ph, hour) <= 1;
    let w = Math.pow(0.5, ageDays / HALF_LIFE_DAYS) * (hour == null ? 1 : sameHour ? 1 : 0.15);
    if (hour != null && sameHour && pd === nowDow) w *= 1.4;
    const key = `${Math.floor(p.lat / CELL_DEG)}:${Math.floor(p.lng / CELL_DEG)}`;
    const c = cells.get(key) || { s: 0, n: 0, h: 0, lat: 0, lng: 0, w: 0 };
    c.s += w; c.n += 1; if (sameHour) c.h += 1;
    c.lat += p.lat * w; c.lng += p.lng * w; c.w += w;
    cells.set(key, c);
  }
  const list = [...cells.entries()]
    .filter(([, c]) => c.w > 0)
    .map(([id, c]) => ({ id, lat: c.lat / c.w, lng: c.lng / c.w, score: c.s, total: c.n, atThisHour: c.h, heat: 0 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, opts.limit ?? 8);
  const top = list[0]?.score || 1;
  return list.map((h) => ({ ...h, heat: Math.round((h.score / top) * 100), score: Math.round(h.score * 100) / 100 }));
}

/** Cuántos pedidos por hora del día (0–23), para el gráfico del panel. */
export function demandByHour(points: DemandPoint[]) {
  const out = Array.from({ length: 24 }, () => 0);
  for (const p of points) out[boliviaParts(p.ms).hour]++;
  return out;
}
