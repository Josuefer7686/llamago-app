/**
 * Tarifas POR DISTANCIA (km de calle), precio fijo al pedir. Lo más económico posible:
 * el conductor se queda con todo menos 1 Bs de comisión para LlamaGO.
 * Precio = bandera + Bs por km, redondeado a Bs entero, con mínimo. Lluvia/noche se suman aparte (lib/surge.ts).
 */
import { roadKm } from './delivery';

export interface Tariff { start: number; perKm: number; min: number }

export type FareVehicle = 'MOTOTAXI' | 'TAXI_AUTO' | 'MOTOCAR';

/**
 * Todo lo que el dueño puede cambiar desde /admin → Tarifas (se guarda en `system_config/fares`).
 * - tariffs: bandera + Bs por km + mínimo de cada vehículo.
 * - pickup: recojo lejano. Desde `freeKm` km de distancia conductor→pasajero se suma `perKm` Bs por km, hasta `maxFee`.
 *   Va ENTERO al conductor (la comisión de LlamaGO sigue siendo la misma de siempre).
 * - cancel: multa si el pasajero cancela cuando el conductor ya venía en camino (ver lib/cancelFine.ts).
 */
export interface FaresConfig {
  tariffs: Record<FareVehicle, Tariff>;
  remolcada: number;
  pickup: { enabled: boolean; freeKm: number; perKm: number; maxFee: number };
  cancel: { enabled: boolean; fee: number; graceSec: number; minMoveKm: number };
}

export const FARES_DOC = 'system_config/fares';

export const DEFAULT_FARES: FaresConfig = {
  tariffs: {
    MOTOTAXI: { start: 3, perKm: 1, min: 5 },
    TAXI_AUTO: { start: 5, perKm: 3, min: 10 },
    MOTOCAR: { start: 15, perKm: 3, min: 25 },
  },
  remolcada: 15,
  pickup: { enabled: true, freeKm: 1, perKm: 0.5, maxFee: 3 },
  cancel: { enabled: true, fee: 2, graceSec: 60, minMoveKm: 0.3 },
};

const num = (v: unknown, def: number, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

/** Junta lo guardado con los valores por defecto y corrige lo absurdo (nunca confía en el documento tal cual). */
export function mergeFares(raw: any): FaresConfig {
  const d = DEFAULT_FARES;
  const tariff = (r: any, def: Tariff): Tariff => ({
    start: num(r?.start, def.start, 0, 200),
    perKm: num(r?.perKm, def.perKm, 0, 100),
    min: num(r?.min, def.min, 1, 500),
  });
  const p = raw?.pickup || {}, c = raw?.cancel || {};
  return {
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
    cancel: {
      enabled: typeof c.enabled === 'boolean' ? c.enabled : d.cancel.enabled,
      fee: num(c.fee, d.cancel.fee, 0, 50),
      graceSec: num(c.graceSec, d.cancel.graceSec, 0, 600),
      minMoveKm: num(c.minMoveKm, d.cancel.minMoveKm, 0, 5),
    },
  };
}

/** Tarifas vigentes en este teléfono (las renueva `hooks/useFares.ts`). Si falla la carga, valen las de por defecto. */
let active: FaresConfig = DEFAULT_FARES;
export const getFares = () => active;
export const setFares = (c: FaresConfig) => { active = c; };

const tariffOf = (service: string): Tariff => getFares().tariffs[service as FareVehicle] ?? getFares().tariffs.MOTOTAXI;

export const priceFor = (t: Tariff, km: number | null) =>
  km == null ? t.min : Math.max(t.min, Math.round(t.start + t.perKm * km));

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
export function rideFare(service: string, km: number | null): number {
  if (service === 'REMOLCADA') return getFares().remolcada;
  return priceFor(tariffOf(service), km);
}

/**
 * TAXÍMETRO (km = Bs): cuando el destino no tiene punto en el mapa (escrito a mano o "acordar en persona"),
 * el precio se calcula con los km REALES del viaje, medidos con el GPS del conductor desde "Iniciar viaje".
 * Misma tarifa que el precio fijo: bandera + Bs por km, con mínimo, + recargo de lluvia/noche.
 * La tarifa se guarda en el viaje al pedirlo, así pasajero y conductor calculan exactamente igual.
 */
export interface MeterTariff { start: number; perKm: number; min: number; surge: number }

export function meterTariff(service: string, surge: number): MeterTariff | null {
  if (service === 'REMOLCADA') return null;
  const t = tariffOf(service);
  return { start: t.start, perKm: t.perKm, min: t.min, surge };
}

/** `extra` = lo que se suma aparte del taxímetro (recojo lejano y multa pendiente del pasajero). */
export const meterPrice = (m: MeterTariff, km: number, extra = 0) =>
  Math.max(m.min, Math.round(m.start + m.perKm * Math.max(0, km))) + (m.surge || 0) + (extra || 0);

/** "Bs 3 + Bs 1 por km" */
export const meterRule = (m: MeterTariff) =>
  `Bs ${m.start} + Bs ${String(m.perKm).replace('.', ',')} por km${m.surge ? ` + Bs ${m.surge} de recargo` : ''}`;
