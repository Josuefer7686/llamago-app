/** Recargos del viaje urbano: lluvia y madrugada. Solo sube el precio sugerido y el mínimo que se puede ofrecer. */

/** Hora de Bolivia (UTC−4, sin horario de verano) a partir de cualquier fecha. */
export const boliviaHour = (d: Date = new Date()) => (d.getUTCHours() + 20) % 24;

/** Noche: desde las 23:00 hasta antes de las 06:00. */
export const isNightHour = (hour: number) => hour >= 23 || hour < 6;

/** Cuántos Bs se suman por CADA motivo (lluvia, noche), según el vehículo. */
export const SURGE_BS: Record<string, number> = { MOTOTAXI: 4, TAXI_AUTO: 4, MOTOCAR: 8, REMOLCADA: 0 };

export interface SurgeInfo {
  raining: boolean;
  night: boolean;
  christmasMode?: boolean;
}

export const surgeAmount = (service: string, s: SurgeInfo) =>
  (SURGE_BS[service] ?? 0) * (Number(s.raining) + Number(s.night));

/** Códigos de clima (WMO) de lluvia real moderada/fuerte, chubascos fuertes o tormenta (ignora llovizna ligera 51–57 y 80). */
export const isRainCode = (c: number) => (c >= 61 && c <= 67) || (c >= 81 && c <= 82) || c >= 95;

/** Lluvia decidida a mano desde /admin: 'auto' usa el clima; 'rain'/'dry' la fuerzan por unas horas. */
export type WeatherMode = 'auto' | 'rain' | 'dry';
export const FORCE_HOURS = 6;
export const WEATHER_DOC = 'system_config/weather';
export const rainUrl = (lat: number, lng: number) => `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=precipitation,weather_code`;
export const RAIN_URL = rainUrl(-11.0, -66.06);
export const rainFromWeather = (c: { precipitation?: number; weather_code?: number } | undefined) =>
  !!c && (Number(c.precipitation) >= 1.0 || isRainCode(Number(c.weather_code)));
