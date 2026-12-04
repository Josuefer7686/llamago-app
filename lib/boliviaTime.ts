/** Bolivia = UTC-4 todo el año. Ayudas para agrupar por día y hora local. */
export const BOLIVIA_OFFSET_MS = -4 * 3600 * 1000;
/** "2026-12-04T13" (día y hora de Bolivia) */
export const hourKey = (ms: number) => new Date(ms + BOLIVIA_OFFSET_MS).toISOString().slice(0, 13);
export const hourOfDay = (ms: number) => new Date(ms + BOLIVIA_OFFSET_MS).getUTCHours();
/** Medianoche de hoy en Bolivia, en milisegundos UTC */
export const startOfBoliviaDay = (ms: number) => Math.floor((ms + BOLIVIA_OFFSET_MS) / 86_400_000) * 86_400_000 - BOLIVIA_OFFSET_MS;
