/**
 * REPARTO INMEDIATO GLOBAL: apenas el pasajero pide un viaje, la solicitud llega AL INSTANTE
 * (0 segundos) a TODOS los conductores conectados de ese tipo de vehículo en la ciudad,
 * sin importar si están cerca o lejos.
 */
import { distanceKm } from './delivery';

export interface Wave { untilSec: number; radiusKm: number }
export const WAVES: Wave[] = [
  { untilSec: Infinity, radiusKm: Infinity },
];

/** Cerca de verdad: alerta de "oportunidad ideal" */
export const GOLDEN_KM = 0.6;
export const NEAR_KM = 1.5;
/** Velocidad media en la ciudad para calcular cuánto tarda en llegar */
const CITY_KMH = 22;

export function waveAt(ageMs: number): { index: number; radiusKm: number; nextInSec: number | null } {
  const s = Math.max(0, ageMs / 1000);
  const index = WAVES.findIndex((w) => s < w.untilSec);
  const w = WAVES[index];
  return { index, radiusKm: w.radiusKm, nextInSec: Number.isFinite(w.untilSec) ? Math.ceil(w.untilSec - s) : null };
}

export type Tier = 'golden' | 'near' | 'normal';
export const tierFor = (km: number | null): Tier => (km == null ? 'normal' : km <= GOLDEN_KM ? 'golden' : km <= NEAR_KM ? 'near' : 'normal');

/** Minutos aproximados en llegar al pasajero (calle ≈ línea recta × 1,3). */
export const etaMin = (km: number) => Math.max(1, Math.round(((km * 1.3) / CITY_KMH) * 60));

/**
 * Categorías del auto (Santa Cruz). "Ahorro" se ofrece a los conductores 40 s después (primero los que cobran normal),
 * "Rápido" corre las oleadas 1,8 veces más rápido (le llega a más conductores antes). Confort y Premium solo las ven
 * los autos de esa categoría (el conductor la elige en su perfil).
 */
export type AutoClass = 'STANDARD' | 'COMFORT' | 'PREMIUM';
export const ECO_DELAY_SEC = 0;
export const FAST_SPEEDUP = 1.8;
export const effectiveAgeMs = (ageMs: number, tier?: string | null) =>
  tier === 'ECO' ? ageMs - ECO_DELAY_SEC * 1000 : tier === 'FAST' ? ageMs * FAST_SPEEDUP : ageMs;
export const classAllows = (driverClass: string | undefined | null, tier?: string | null) => {
  if (tier === 'PREMIUM') return driverClass === 'PREMIUM';
  if (tier === 'COMFORT') return driverClass === 'COMFORT' || driverClass === 'PREMIUM';
  return true;
};

export interface Visibility { visible: boolean; km: number | null; tier: Tier; eta: number | null }

/**
 * ¿Este conductor ya puede ver la solicitud? Sin ubicación del conductor, solo en la última oleada.
 * `createdAtMs` es la hora en que el pasajero pidió.
 */
export function rideVisibility(
  driver: { lat: number; lng: number } | null | undefined,
  pickup: { lat: number; lng: number } | null | undefined,
  createdAtMs: number,
  now = Date.now(),
  tier?: string | null,
  driverClass?: string | null,
): Visibility {
  const km = driver && pickup && Number.isFinite(pickup.lat) ? distanceKm(driver, pickup) : null;
  const age = effectiveAgeMs(now - (createdAtMs || now), tier);
  const { radiusKm } = waveAt(age);
  const visible = age >= 0 && classAllows(driverClass, tier) && (km == null ? !Number.isFinite(radiusKm) : km <= radiusKm);
  return { visible, km, tier: tierFor(km), eta: km == null ? null : etaMin(km) };
}

export const fmtDist = (km: number) => (km < 1 ? `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m` : `${km.toFixed(1).replace('.', ',')} km`);

/** ¿Este vehículo atiende este servicio? (igual que el filtro de la app del conductor) */
export function canServe(driverVehicle: string | undefined, service: string | undefined) {
  const v = driverVehicle || 'MOTOTAXI', s = service || 'MOTOTAXI';
  if (v === 'BICI') return false; // Bicicleta atiende solo Delivery y Mandados
  if (v === 'TAXI_AUTO') return s === 'TAXI_AUTO';
  if (v === 'MOTOCAR') return s === 'MOTOCAR' || s === 'REMOLCADA';
  return s === 'MOTOTAXI' || s === 'REMOLCADA';
}
