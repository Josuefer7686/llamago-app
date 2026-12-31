/**
 * Tarifas POR DISTANCIA (km de calle), precio fijo al pedir. Lo más económico posible:
 * el conductor se queda con todo menos 1 Bs de comisión para LlamaGO.
 * Precio = bandera + Bs por km, redondeado a Bs entero, con mínimo. Lluvia/noche se suman aparte (lib/surge.ts).
 */
import { roadKm } from './delivery';
import type { RegionId } from './regions';

/** perMin solo se usa en las ciudades que cobran por MINUTOS (Santa Cruz); perKm en las de por kilómetro. */
export interface Tariff { start: number; perKm: number; min: number; perMin?: number }

export type FareVehicle = 'MOTOTAXI' | 'TAXI_AUTO' | 'MOTOCAR';

/**
 * Categorías del auto (solo ciudades que las activan, hoy Santa Cruz; como Uber / Yango / inDrive):
 * ECO "Ahorro" = más barato y tarda más en llegar; STANDARD = el precio base; FAST "Rápido" = más caro, el viaje le llega
 * antes a los conductores; COMFORT = auto más nuevo con aire acondicionado; PREMIUM = el mejor auto.
 * El precio de cada una es el del viaje normal × `mult`, siempre a Bs entero hacia arriba.
 */
export type TierId = 'ECO' | 'STANDARD' | 'FAST' | 'COMFORT' | 'PREMIUM';
export const TIER_ORDER: TierId[] = ['ECO', 'STANDARD', 'FAST', 'COMFORT', 'PREMIUM'];
export interface TierDef { label: string; desc: string; mult: number; enabled: boolean }

/**
 * Todo lo que el dueño puede cambiar desde /admin → Tarifas (se guarda en `system_config/fares`).
 * - tariffs: bandera + Bs por km + mínimo de cada vehículo.
 * - pickup: recojo lejano. Desde `freeKm` km de distancia conductor→pasajero se suma `perKm` Bs por km, hasta `maxFee`.
 *   Va ENTERO al conductor (la comisión de LlamaGO sigue siendo la misma de siempre).
 */
export interface ErrandsFareConfig {
  baseBs: number;
  includedKm: number;
  perKmExtraBs: number;
  freeWaitMin: number;
  waitPerMinBs: number;
  maxWaitFeeBs: number;
  commissionBs: number;
}

export interface FaresConfig {
  /** 'KM' = bandera + Bs por km (Riberalta). 'MIN' = bandera + Bs por minuto estimado (Santa Cruz). */
  mode: 'KM' | 'MIN';
  /** Velocidad media de la ciudad en km/h: sirve para estimar los minutos de un viaje a partir de los km de calle */
  speedKmh: number;
  /** Vehículos que existen en esta ciudad */
  vehicles: FareVehicle[];
  /** Categorías del auto (null = esta ciudad no las usa) */
  tiers: Record<TierId, TierDef> | null;
  tariffs: Record<FareVehicle, Tariff>;
  remolcada: number;
  pickup: { enabled: boolean; freeKm: number; perKm: number; maxFee: number };
  errands: ErrandsFareConfig;
}

/** Riberalta conserva su documento de siempre; cada ciudad nueva tiene el suyo (cajones separados). */
export const faresDoc = (region: RegionId = 'RIBERALTA') => (region === 'RIBERALTA' ? 'system_config/fares' : `system_config/fares_${region}`);
export const FARES_DOC = faresDoc('RIBERALTA');

export const DEFAULT_FARES: FaresConfig = {
  mode: 'KM',
  speedKmh: 20,
  vehicles: ['MOTOTAXI', 'TAXI_AUTO', 'MOTOCAR'],
  tiers: null,
  tariffs: {
    MOTOTAXI: { start: 3, perKm: 1, min: 5 },
    TAXI_AUTO: { start: 5, perKm: 3, min: 15 },
    MOTOCAR: { start: 15, perKm: 3, min: 25 },
  },
  remolcada: 15,
  pickup: { enabled: true, freeKm: 1, perKm: 0.5, maxFee: 3 },
  errands: { baseBs: 12, includedKm: 2, perKmExtraBs: 2, freeWaitMin: 5, waitPerMinBs: 0.34, maxWaitFeeBs: 10, commissionBs: 1 },
};

/**
 * SANTA CRUZ: por MINUTOS (como Yango/Uber). Referencia (tarifas públicas de Yango, dic-2026): Moto Bs 5 + 0,52/km + 0,35/min;
 * Económico Bs 6 + 0,94/km + 0,50/min. Aquí: Moto Bs 4 + 0,50/min (mín. 6) y Auto Bs 5 + 0,65/min (mín. 8) ≈ lo mismo que ellos,
 * pero el conductor se queda con todo menos Bs 1 (ellos le cobran 20–30 %). No hay motocar. Todo editable en /admin.
 */
export const SANTA_CRUZ_FARES: FaresConfig = {
  mode: 'MIN',
  speedKmh: 20,
  vehicles: ['MOTOTAXI', 'TAXI_AUTO'],
  // Calibrado con los videos de Yango / Uber / inDrive (mismo viaje de ~17 min): Económico 21, Confort 25 (×1,19), Business 27 (×1,29),
  // UberX 31 → Ahorra 29 (×0,94), Comfort 35 (×1,13), Black 47 (×1,5). Nosotros quedamos por debajo de todos.
  tiers: {
    ECO: { label: 'Ahorro', desc: 'Más barato · puede tardar más en llegar', mult: 0.9, enabled: true },
    STANDARD: { label: 'Normal', desc: 'Viaje económico', mult: 1, enabled: true },
    FAST: { label: 'Rápido', desc: 'Prioridad: el conductor más cercano', mult: 1.15, enabled: true },
    COMFORT: { label: 'Confort', desc: 'Auto más nuevo con aire acondicionado', mult: 1.2, enabled: true },
    PREMIUM: { label: 'Premium', desc: 'El mejor auto, conductores seleccionados', mult: 1.4, enabled: true },
  },
  tariffs: {
    MOTOTAXI: { start: 4, perKm: 0, perMin: 0.5, min: 6 },
    TAXI_AUTO: { start: 5, perKm: 0, perMin: 0.65, min: 8 },
    MOTOCAR: { start: 15, perKm: 0, perMin: 1, min: 25 },
  },
  remolcada: 15,
  pickup: { enabled: true, freeKm: 1, perKm: 0.5, maxFee: 3 },
  errands: { baseBs: 15, includedKm: 2, perKmExtraBs: 2.5, freeWaitMin: 5, waitPerMinBs: 0.6, maxWaitFeeBs: 35, commissionBs: 1 },
};

export const DEFAULT_FARES_BY_REGION: Record<RegionId, FaresConfig> = { RIBERALTA: DEFAULT_FARES, SANTA_CRUZ: SANTA_CRUZ_FARES };

const num = (v: unknown, def: number, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

/** Junta lo guardado con los valores por defecto y corrige lo absurdo (nunca confía en el documento tal cual). */
export function mergeFares(raw: any, region: RegionId = 'RIBERALTA'): FaresConfig {
  const d = DEFAULT_FARES_BY_REGION[region] ?? DEFAULT_FARES;
  const tariff = (r: any, def: Tariff): Tariff => ({
    start: num(r?.start, def.start, 0, 200),
    perKm: num(r?.perKm, def.perKm, 0, 100),
    min: num(r?.min, def.min, 1, 500),
    ...(def.perMin != null || r?.perMin != null ? { perMin: num(r?.perMin, def.perMin ?? 0, 0, 50) } : {}),
  });
  const p = raw?.pickup || {}, e = raw?.errands || {};
  return {
    mode: raw?.mode === 'MIN' || raw?.mode === 'KM' ? raw.mode : d.mode,
    speedKmh: num(raw?.speedKmh, d.speedKmh, 5, 80),
    vehicles: d.vehicles,
    tiers: d.tiers
      ? (Object.fromEntries(TIER_ORDER.map((id) => [id, {
          label: d.tiers![id].label, desc: d.tiers![id].desc,
          mult: num(raw?.tiers?.[id]?.mult, d.tiers![id].mult, 0.5, 3),
          enabled: id === 'STANDARD' ? true : typeof raw?.tiers?.[id]?.enabled === 'boolean' ? raw.tiers[id].enabled : d.tiers![id].enabled,
        }])) as Record<TierId, TierDef>)
      : null,
    tariffs: {
      MOTOTAXI: tariff(raw?.tariffs?.MOTOTAXI, d.tariffs.MOTOTAXI),
      TAXI_AUTO: tariff(raw?.tariffs?.TAXI_AUTO, d.tariffs.TAXI_AUTO),
      MOTOCAR: tariff(raw?.tariffs?.MOTOCAR, d.tariffs.MOTOCAR),
    },
    remolcada: num(raw?.remolcada, d.remolcada, 1, 500),
    pickup: {
      enabled: typeof p.enabled === 'boolean' ? p.enabled : d.pickup.enabled,
      freeKm: num(p.freeKm, d.pickup.freeKm, 0, 20),
      perKm: num(p.perKm, d.pickup.perKm, 0, 20),
      maxFee: num(p.maxFee, d.pickup.maxFee, 0, 50),
    },
    errands: {
      baseBs: num(e.baseBs, d.errands.baseBs, 5, 100),
      includedKm: num(e.includedKm, d.errands.includedKm, 0, 15),
      perKmExtraBs: num(e.perKmExtraBs, d.errands.perKmExtraBs, 0, 20),
      freeWaitMin: num(e.freeWaitMin, d.errands.freeWaitMin, 0, 30),
      waitPerMinBs: num(e.waitPerMinBs, d.errands.waitPerMinBs, 0, 10),
      maxWaitFeeBs: num(e.maxWaitFeeBs, d.errands.maxWaitFeeBs, 0, 100),
      commissionBs: num(e.commissionBs, d.errands.commissionBs, 0, 20),
    },
  };
}

/** Tarifas vigentes en este teléfono (las renueva `hooks/useFares.ts`). Si falla la carga, valen las de por defecto. */
const loaded: Partial<Record<RegionId, FaresConfig>> = {};
let curRegion: RegionId = 'RIBERALTA';
/** La región cambia los precios (lo marca `hooks/useFares.ts` según el GPS). Sin tarifas cargadas valen las de fábrica de esa ciudad. */
export const setFareRegion = (r: RegionId) => { curRegion = r; };
export const getFares = (): FaresConfig => loaded[curRegion] ?? DEFAULT_FARES_BY_REGION[curRegion];
export const setFares = (c: FaresConfig, region: RegionId = curRegion) => { loaded[region] = c; };

const tariffOf = (service: string): Tariff => getFares().tariffs[service as FareVehicle] ?? getFares().tariffs.MOTOTAXI;

/** Bs enteros, siempre hacia ARRIBA: 4,1 km cuesta más que 4,0 km (los metros sueltos cuentan). El 1e-9 evita que 4,0000001 salte. */
const upBs = (v: number) => Math.ceil(v - 1e-9);

/** Minutos estimados de un viaje de `km` km de calle, a la velocidad media de la ciudad. */
export const estMinutes = (km: number, speedKmh = getFares().speedKmh) => (km / Math.max(5, speedKmh)) * 60;

export const priceFor = (t: Tariff, km: number | null, cfg: FaresConfig = getFares(), mult = 1) =>
  km == null
    ? upBs(t.min * mult)
    : Math.max(upBs(t.min * mult), upBs((t.start + (cfg.mode === 'MIN' ? (t.perMin ?? 0) * estMinutes(km, cfg.speedKmh) : t.perKm * km)) * mult));

/** Multiplicador de la categoría (solo autos y solo en ciudades con categorías) */
export const tierMult = (service: string, tier?: string | null, cfg: FaresConfig = getFares()) =>
  service === 'TAXI_AUTO' && cfg.tiers && tier && cfg.tiers[tier as TierId]?.enabled ? cfg.tiers[tier as TierId].mult : 1;

/**
 * Recojo lejano: lo que se le suma al viaje cuando el conductor viene de lejos a buscar al pasajero.
 * Los primeros `freeKm` km son gratis; después `perKm` por cada km, con tope. En pasos de Bs 0,50.
 */
export function pickupFee(km: number | null | undefined, cfg: FaresConfig['pickup'] = getFares().pickup): number {
  if (!cfg.enabled || km == null || !Number.isFinite(km)) return 0;
  const raw = Math.min(cfg.maxFee, Math.max(0, km - cfg.freeKm) * cfg.perKm);
  return Math.round(raw * 2) / 2;
}

/** Lo más que puede sumar el recojo (para avisarle al pasajero al pedir). */
export const maxPickupFee = () => (getFares().pickup.enabled ? getFares().pickup.maxFee : 0);

/** "Bs 7" o "Bs 7,50" */
export const fmtBs = (v: number) => `Bs ${String(Math.round(v * 100) / 100).replace('.', ',')}`;

/** Km por calle entre dos puntos (null si falta alguno). */
export const tripKm = (
  a: { lat: number; lng: number } | null | undefined,
  b: { lat: number; lng: number } | null | undefined,
) => (a && b ? roadKm(a, b) : null);

/** Precio fijo del viaje urbano (sin recargos). Sin destino conocido: el mínimo. */
export function rideFare(service: string, km: number | null, tier?: string | null): number {
  if (service === 'REMOLCADA') return getFares().remolcada;
  return priceFor(tariffOf(service), km, getFares(), tierMult(service, tier));
}

/**
 * TAXÍMETRO (km = Bs): cuando el destino no tiene punto en el mapa (escrito a mano o "acordar en persona"),
 * el precio se calcula con los km REALES del viaje, medidos con el GPS del conductor desde "Iniciar viaje".
 * Misma tarifa que el precio fijo: bandera + Bs por km, con mínimo, + recargo de lluvia/noche.
 * La tarifa se guarda en el viaje al pedirlo, así pasajero y conductor calculan exactamente igual.
 */
export interface MeterTariff { start: number; perKm: number; min: number; surge: number }

export function meterTariff(service: string, surge: number, tier?: string | null): MeterTariff | null {
  if (service === 'REMOLCADA') return null;
  const t = tariffOf(service), cfg = getFares();
  // En ciudades por minuto el taxímetro cobra por km con el valor equivalente (Bs/min × 60 ÷ velocidad media):
  // el que espera en un semáforo no infla el precio y sale parecido al precio fijo.
  const perKm = cfg.mode === 'MIN' ? Math.round(((t.perMin ?? 0) * 60 / cfg.speedKmh) * 100) / 100 : t.perKm;
  const m = tierMult(service, tier);
  const r2 = (n: number) => Math.round(n * m * 100) / 100;
  return { start: r2(t.start), perKm: r2(perKm), min: Math.ceil(t.min * m - 1e-9), surge };
}

/** `extra` = lo que se suma aparte del taxímetro (recojo lejano y multa pendiente del pasajero). */
export const meterPrice = (m: MeterTariff, km: number, extra = 0) =>
  Math.max(m.min, upBs(m.start + m.perKm * Math.max(0, km))) + (m.surge || 0) + (extra || 0);

/** "Bs 3 + Bs 1 por km" */
export const meterRule = (m: MeterTariff) =>
  `Bs ${m.start} + Bs ${String(m.perKm).replace('.', ',')} por km${m.surge ? ` + Bs ${m.surge} de recargo` : ''}`;
