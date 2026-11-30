import 'server-only';
import { getAdminDb } from './firebaseAdmin';
import { PLACE_CATEGORIES, inServiceArea, type Place } from './places';

const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export async function listPlaces(onlyActive: boolean): Promise<Place[]> {
  const db = getAdminDb();
  if (!db) return [];
  const snap = await db.collection('places').get();
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as Place)
    .filter((p) => !onlyActive || p.active !== false)
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

/** Valida y guarda (crea si no trae id). Devuelve el lugar o un error en español. */
export async function savePlace(input: Record<string, unknown>): Promise<{ ok: true; place: Place } | { ok: false; error: string }> {
  const db = getAdminDb();
  if (!db) return { ok: false, error: 'Firebase Admin sin configurar' };
  const name = clean(input.name, 80);
  if (name.length < 2) return { ok: false, error: 'Escribe el nombre del lugar.' };
  const category = PLACE_CATEGORIES.some((c) => c.id === input.category) ? (input.category as Place['category']) : 'otro';
  const lat = Number(input.lat), lng = Number(input.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { ok: false, error: 'Marca el lugar en el mapa.' };
  if (!inServiceArea(lat, lng)) return { ok: false, error: 'Ese punto está fuera de la zona (Riberalta y alrededores).' };
  const aliases = (Array.isArray(input.aliases) ? input.aliases : String(input.aliases ?? '').split(','))
    .map((a) => clean(a, 40)).filter((a) => a.length >= 2).slice(0, 10);
  const now = Date.now();
  const ref = typeof input.id === 'string' && input.id ? db.collection('places').doc(input.id) : db.collection('places').doc();
  const prev = (await ref.get()).data() as Place | undefined;
  const place: Place = {
    id: ref.id, name, category, aliases,
    address: clean(input.address, 120),
    lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6,
    active: input.active !== false,
    createdAtMs: prev?.createdAtMs ?? now, updatedAtMs: now,
  };
  const { id: _omit, ...data } = place;
  void _omit;
  await ref.set(data);
  return { ok: true, place };
}

export async function deletePlace(id: string) {
  const db = getAdminDb();
  if (!db || !id) return false;
  await db.collection('places').doc(id).delete();
  return true;
}
