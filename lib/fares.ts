/**
 * Tarifas POR DISTANCIA (km de calle), precio fijo al pedir. Lo más económico posible:
 * el conductor se queda con todo menos 1 Bs de comisión para LlamaGO.
 * Precio = bandera + Bs por km, redondeado a Bs entero, con mínimo. Lluvia/noche se suman aparte (lib/surge.ts).
 */
import { roadKm } from './delivery';

export interface Tariff { start: number; perKm: number; min: number }

export const RIDE_TARIFFS: Record<string, Tariff> = {
  MOTOTAXI: { start: 3, perKm: 1, min: 5 },
  TAXI_AUTO: { start: 5, perKm: 3, min: 10 },
  MOTOCAR: { start: 15, perKm: 3, min: 25 },
};

/** Auxilio mecánico (remolcada): precio fijo, es una emergencia. */
export const REMOLCADA_FARE = 15;

export const priceFor = (t: Tariff, km: number | null) =>
  km == null ? t.min : Math.max(t.min, Math.round(t.start + t.perKm * km));

/** Km por calle entre dos puntos (null si falta alguno). */
export const tripKm = (
  a: { lat: number; lng: number } | null | undefined,
  b: { lat: number; lng: number } | null | undefined,
) => (a && b ? roadKm(a, b) : null);

/** Precio fijo del viaje urbano (sin recargos). Sin destino conocido: el mínimo. */
export function rideFare(service: string, km: number | null): number {
  if (service === 'REMOLCADA') return REMOLCADA_FARE;
  return priceFor(RIDE_TARIFFS[service] ?? RIDE_TARIFFS.MOTOTAXI, km);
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
  const t = RIDE_TARIFFS[service] ?? RIDE_TARIFFS.MOTOTAXI;
  return { start: t.start, perKm: t.perKm, min: t.min, surge };
}

export const meterPrice = (m: MeterTariff, km: number) =>
  Math.max(m.min, Math.round(m.start + m.perKm * Math.max(0, km))) + (m.surge || 0);

/** "Bs 3 + Bs 1 por km" */
export const meterRule = (m: MeterTariff) =>
  `Bs ${m.start} + Bs ${String(m.perKm).replace('.', ',')} por km${m.surge ? ` + Bs ${m.surge} de recargo` : ''}`;
