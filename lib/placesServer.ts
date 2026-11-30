import 'server-only';
import { randomUUID } from 'node:crypto';
import { getAdminDb } from './firebaseAdmin';
import { PLACES_DOC, PLACE_CATEGORIES, inServiceArea, type Place } from './places';

const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** Todos los lugares viven en UN documento (≈600 lugares, ~100 KB): la app los lee con 1 sola lectura. */
async function readAll(): Promise<Place[]> {
  const db = getAdminDb();
  if (!db) return [];
  const d = (await db.doc(PLACES_DOC).get()).data() as { items?: Place[] } | undefined;
  return d?.items || [];
}

export async function listPlaces(onlyActive: boolean): Promise<Place[]> {
  return (await readAll())
    .filter((p) => !onlyActive || p.active !== false)
    .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0) || a.name.localeCompare(b.name, 'es'));
}

/** Valida y guarda (crea si no trae id). Devuelve el lugar o un error en español. */
export async function savePlace(input: Record<string, unknown>): Promise<{ ok: true; place: Place } | { ok: false; error: string }> {
  const db = getAdminDb();
  if (!db) return { ok: false, error: 'Firebase Admin sin configurar' };
  const name = clean(input.name, 80);
  if (name.length < 2) return { ok: false, error: 'Escribe el nombre del lugar.' };
  const category = PLACE_CATEGORIES.some((c) => c.id === input.category) ? (input.category as Place['category']) : 'otro';
  const lat = Number(input.lat), lng = Number(input.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { ok: false, error: 'Marca el lugar en el mapa o escribe sus coordenadas.' };
  if (!inServiceArea(lat, lng)) return { ok: false, error: 'Ese punto está fuera de la zona (Riberalta y alrededores).' };
  const aliases = (Array.isArray(input.aliases) ? input.aliases : String(input.aliases ?? '').split(','))
    .map((a) => clean(a, 40)).filter((a) => a.length >= 2).slice(0, 10);
  const now = Date.now();
  const ref = db.doc(PLACES_DOC);
  return db.runTransaction(async (tx) => {
    const items: Place[] = ((await tx.get(ref)).data()?.items as Place[]) || [];
    const id = typeof input.id === 'string' && input.id ? input.id : randomUUID().replace(/-/g, '').slice(0, 14);
    const prev = items.find((p) => p.id === id);
    const place: Place = {
      id, name, category, aliases,
      kind: clean(input.kind, 30) || prev?.kind || PLACE_CATEGORIES.find((c) => c.id === category)?.label || 'Lugar',
      source: prev?.source ?? 'admin',
      rank: prev?.rank ?? 0,
      address: clean(input.address, 120),
      lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6,
      active: input.active !== false,
      createdAtMs: prev?.createdAtMs ?? now, updatedAtMs: now,
    };
    const next = prev ? items.map((p) => (p.id === id ? place : p)) : [...items, place];
    tx.set(ref, { items: next, updatedAtMs: now });
    return { ok: true as const, place };
  });
}

export async function deletePlace(id: string) {
  const db = getAdminDb();
  if (!db || !id) return false;
  const ref = db.doc(PLACES_DOC);
  await db.runTransaction(async (tx) => {
    const items: Place[] = ((await tx.get(ref)).data()?.items as Place[]) || [];
    tx.set(ref, { items: items.filter((p) => p.id !== id), updatedAtMs: Date.now() });
  });
  return true;
}
