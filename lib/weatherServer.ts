import 'server-only';
import { getAdminDb } from './firebaseAdmin';
import { WEATHER_DOC, type WeatherMode } from './surge';

/** Modo de lluvia vigente (un forzado vencido vuelve a 'auto'). */
export async function readWeatherMode(): Promise<{ mode: WeatherMode; untilMs: number | null }> {
  const db = getAdminDb();
  if (!db) return { mode: 'auto', untilMs: null };
  const d = (await db.doc(WEATHER_DOC).get()).data() as { mode?: WeatherMode; untilMs?: number } | undefined;
  if (!d?.mode || d.mode === 'auto' || !d.untilMs || d.untilMs < Date.now()) return { mode: 'auto', untilMs: null };
  return { mode: d.mode, untilMs: d.untilMs };
}
