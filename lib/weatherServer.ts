import 'server-only';
import { getAdminDb } from './firebaseAdmin';
import { WEATHER_DOC, type WeatherMode } from './surge';

/** Modo de lluvia vigente y bandera de Modo Navidad (por defecto activo hasta apagarlo en /admin). */
export async function readWeatherMode(): Promise<{ mode: WeatherMode; untilMs: number | null; christmasMode: boolean }> {
  const db = getAdminDb();
  if (!db) return { mode: 'auto', untilMs: null, christmasMode: true };
  const d = (await db.doc(WEATHER_DOC).get()).data() as { mode?: WeatherMode; untilMs?: number; christmasMode?: boolean } | undefined;
  const christmasMode = d?.christmasMode !== false;
  if (!d?.mode || d.mode === 'auto' || !d.untilMs || d.untilMs < Date.now()) {
    return { mode: 'auto', untilMs: null, christmasMode };
  }
  return { mode: d.mode, untilMs: d.untilMs, christmasMode };
}
