import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyCaller } from '@/lib/safety';
import { cleanText, VEHICLE_TYPES } from '@/lib/driverVerification';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DRAFT_COLLECTION = 'driver_onboarding_drafts';
const ALLOWED_STAGES = new Set(['chooseVehicles', 'vehicleDetails', 'scanId', 'faceVerify', 'vehiclePhoto']);
const ALLOWED_PHOTO_KEYS = new Set([
  'idFront',
  'idBack',
  'facePhoto',
  'liveFrame',
  'vehicle_MOTOTAXI',
  'vehicle_MOTOCAR',
  'vehicle_TAXI_AUTO',
]);
const JPEG_DATA_URL = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
const MAX_DRAFT_PHOTO_BYTES = 280_000;

async function deleteDraftAndPhotos(db: FirebaseFirestore.Firestore, uid: string) {
  const ref = db.collection(DRAFT_COLLECTION).doc(uid);
  const photosSnap = await ref.collection('photos').get();
  await Promise.all([
    ...photosSnap.docs.map((d) => d.ref.delete().catch(() => {})),
    ref.delete().catch(() => {}),
  ]);
}

/** Lee el borrador guardado de registro del conductor en la nube (sobrevive borrar/reinstalar la app). */
export async function GET(req: NextRequest) {
  const uid = await verifyCaller(req);
  if (!uid) return NextResponse.json({ ok: false, error: 'Inicia sesión de nuevo.' }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Servicio no disponible.' }, { status: 503 });

  const ref = db.collection(DRAFT_COLLECTION).doc(uid);
  const [snap, photosSnap] = await Promise.all([ref.get(), ref.collection('photos').get()]);
  if (!snap.exists && photosSnap.empty) {
    return NextResponse.json({ ok: true, draft: null });
  }

  const data = snap.data() || {};
  const photos: Record<string, string> = {};
  for (const d of photosSnap.docs) {
    const val = d.data()?.data;
    if (typeof val === 'string' && val.startsWith('data:image/jpeg;base64,')) {
      photos[d.id] = val;
    }
  }

  return NextResponse.json({
    ok: true,
    draft: {
      stage: String(data.stage || 'chooseVehicles'),
      selectedTypes: Array.isArray(data.selectedTypes) ? data.selectedTypes : ['MOTOTAXI'],
      drafts: data.drafts && typeof data.drafts === 'object' ? data.drafts : {},
      fullName: String(data.fullName || ''),
      idNumber: String(data.idNumber || ''),
      updatedAtMs: Number(data.updatedAtMs) || 0,
      photos,
    },
  });
}

/** Guarda o actualiza el progreso del registro del conductor (paso, vehículos, datos y fotos). */
export async function POST(req: NextRequest) {
  const uid = await verifyCaller(req);
  if (!uid) return NextResponse.json({ ok: false, error: 'Inicia sesión de nuevo.' }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Servicio no disponible.' }, { status: 503 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Pedido inválido.' }, { status: 400 });
  }

  const stage = ALLOWED_STAGES.has(String(body.stage)) ? String(body.stage) : 'chooseVehicles';
  const rawTypes = Array.isArray(body.selectedTypes) ? body.selectedTypes : [];
  const selectedTypes = rawTypes
    .map((t: unknown) => String(t).toUpperCase())
    .filter((t: string): t is (typeof VEHICLE_TYPES)[number] => (VEHICLE_TYPES as readonly string[]).includes(t))
    .slice(0, 3);

  const cleanDrafts: Record<string, { model: string; color: string; year: string }> = {};
  if (body.drafts && typeof body.drafts === 'object') {
    for (const k of VEHICLE_TYPES) {
      const entry = body.drafts[k];
      if (!entry || typeof entry !== 'object') continue;
      cleanDrafts[k] = {
        model: cleanText(entry.model, 60),
        color: cleanText(entry.color, 24) || 'Amarillo',
        year: cleanText(entry.year, 8) || '2022',
      };
    }
  }

  const now = Date.now();
  const ref = db.collection(DRAFT_COLLECTION).doc(uid);
  const writes: Promise<unknown>[] = [
    ref.set(
      {
        stage,
        selectedTypes: selectedTypes.length ? selectedTypes : ['MOTOTAXI'],
        drafts: cleanDrafts,
        fullName: cleanText(body.fullName, 80),
        idNumber: cleanText(body.idNumber, 20),
        updatedAtMs: now,
      },
      { merge: true },
    ),
  ];

  if (body.photos && typeof body.photos === 'object') {
    for (const [k, raw] of Object.entries(body.photos as Record<string, unknown>)) {
      if (!ALLOWED_PHOTO_KEYS.has(k) || typeof raw !== 'string') continue;
      if (!JPEG_DATA_URL.test(raw)) continue;
      const approxBytes = Math.floor(((raw.length - 23) * 3) / 4);
      if (approxBytes <= 2_000 || approxBytes > MAX_DRAFT_PHOTO_BYTES) continue;
      writes.push(ref.collection('photos').doc(k).set({ data: raw, updatedAtMs: now }));
    }
  }

  await Promise.all(writes);
  return NextResponse.json({ ok: true, updatedAtMs: now });
}

export async function DELETE(req: NextRequest) {
  const uid = await verifyCaller(req);
  if (!uid) return NextResponse.json({ ok: false, error: 'Inicia sesión de nuevo.' }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Servicio no disponible.' }, { status: 503 });

  await deleteDraftAndPhotos(db, uid);
  return NextResponse.json({ ok: true });
}
