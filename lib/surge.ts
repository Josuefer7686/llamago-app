/** Recargos del viaje urbano: lluvia y madrugada. Solo sube el precio sugerido y el mínimo que se puede ofrecer. */

/** Hora de Bolivia (UTC−4, sin horario de verano) a partir de cualquier fecha. */
export const boliviaHour = (d: Date = new Date()) => (d.getUTCHours() + 20) % 24;

/** Noche: desde las 23:00 hasta antes de las 06:00. */
export const isNightHour = (hour: number) => hour >= 23 || hour < 6;

/** Cuántos Bs se suman por CADA motivo (lluvia, noche), según el vehículo. */
export const SURGE_BS: Record<string, number> = { MOTOTAXI: 5, TAXI_AUTO: 10, MOTOCAR: 10, REMOLCADA: 0 };

export interface SurgeInfo {
  raining: boolean;
  night: boolean;
}

export const surgeAmount = (service: string, s: SurgeInfo) =>
  (SURGE_BS[service] ?? 0) * (Number(s.raining) + Number(s.night));

/** Códigos de clima (WMO) que son lluvia, llovizna, chubascos o tormenta. */
export const isRainCode = (c: number) => (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95;
