/**
 * Tarifas por MINUTOS (precio fijo al pedir, no taxímetro).
 * Minutos estimados = km por calle × MIN_PER_KM (≈ 25 km/h en la ciudad).
 * Precio = arranque + Bs por minuto, con mínimo. Lluvia/noche se suman aparte (lib/surge.ts).
 */
import { roadKm } from './delivery';

export const MIN_PER_KM = 2.4;

export interface Tariff { start: number; perMin: number; min: number }

export const RIDE_TARIFFS: Record<string, Tariff> = {
  MOTOTAXI: { start: 3, perMin: 0.7, min: 7 },
  TAXI_AUTO: { start: 15, perMin: 2, min: 25 },
  MOTOCAR: { start: 30, perMin: 2, min: 40 },
};

/** Auxilio mecánico (remolcada): precio fijo, es una emergencia. */
export const REMOLCADA_FARE = 15;

export const minutesForKm = (km: number) => Math.max(1, Math.round(km * MIN_PER_KM));

export const priceFor = (t: Tariff, minutes: number | null) =>
  minutes == null ? t.min : Math.max(t.min, Math.round(t.start + t.perMin * minutes));

/** Minutos estimados entre dos puntos (null si falta alguno). */
export const tripMinutes = (
  a: { lat: number; lng: number } | null | undefined,
  b: { lat: number; lng: number } | null | undefined,
) => (a && b ? minutesForKm(roadKm(a, b)) : null);

/** Precio fijo del viaje urbano (sin recargos). Sin destino conocido: el mínimo. */
export function rideFare(service: string, minutes: number | null): number {
  if (service === 'REMOLCADA') return REMOLCADA_FARE;
  return priceFor(RIDE_TARIFFS[service] ?? RIDE_TARIFFS.MOTOTAXI, minutes);
}
