import 'server-only';
import { getAdminDb } from './firebaseAdmin';
import { DEFAULT_FARES, FARES_DOC, mergeFares, type FaresConfig } from './fares';

let cache: { at: number; v: FaresConfig } | null = null;
export const clearFaresCache = () => { cache = null; };

/** Tarifas vigentes (lo guardado en el panel mezclado con los valores por defecto). Caché de 30 s. */
export async function readFares(force = false): Promise<FaresConfig> {
  if (!force && cache && Date.now() - cache.at < 30_000) return cache.v;
  const db = getAdminDb();
  if (!db) return DEFAULT_FARES;
  const raw = (await db.doc(FARES_DOC).get()).data();
  const v = mergeFares(raw);
  cache = { at: Date.now(), v };
  return v;
}
