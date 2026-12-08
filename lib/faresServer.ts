import 'server-only';
import { getAdminDb } from './firebaseAdmin';
import { DEFAULT_FARES_BY_REGION, faresDoc, mergeFares, type FaresConfig } from './fares';
import type { RegionId } from './regions';

const cache: Partial<Record<RegionId, { at: number; v: FaresConfig }>> = {};
export const clearFaresCache = () => { delete cache.RIBERALTA; delete cache.SANTA_CRUZ; };

/**
 * Tarifas vigentes (lo guardado en el panel mezclado con los valores por defecto).
 * Caché de 5 s: el cambio hecho en /admin se ve en los teléfonos casi al instante (el POST además la borra).
 */
export async function readFares(force = false, region: RegionId = 'RIBERALTA'): Promise<FaresConfig> {
  const hit = cache[region];
  if (!force && hit && Date.now() - hit.at < 5_000) return hit.v;
  const db = getAdminDb();
  if (!db) return DEFAULT_FARES_BY_REGION[region];
  const raw = (await db.doc(faresDoc(region)).get()).data();
  const v = mergeFares(raw, region);
  cache[region] = { at: Date.now(), v };
  return v;
}
