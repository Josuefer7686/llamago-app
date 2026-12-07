import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { isAdminRequest } from '@/lib/adminAuth';
import { pushMany, withPush } from '@/lib/adminMessaging';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const COOLDOWN_MS = 3 * 60 * 1000;
const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

/**
 * Envía un aviso push desde el panel (Web + APK Android FCM). Audiencias:
 *  - user: una persona (para probar), - drivers: conductores, - passengers: todos los pasajeros,
 *  - unfinished_drivers: conductores que no completaron verificación,
 *  - list: una lista de personas (ej. los que se quedaron sin viaje).
 * Solo a quien activó avisos. Masivos: máximo 1 cada 3 minutos por audiencia. Se guarda un registro.
 */
export async function POST(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });
  const b = await req.json().catch(() => ({}));
  const title = clean(b.title, 60), text = clean(b.body, 180);
  if (!title || !text) return NextResponse.json({ ok: false, error: 'Escribe el título y el mensaje.' }, { status: 400 });
  const audience = String(b.audience || '');

  let ids: string[] = [];
  if (audience === 'user') ids = [clean(b.userId, 80)];
  else if (audience === 'list') ids = (Array.isArray(b.userIds) ? b.userIds : []).map((x: unknown) => clean(x, 80)).slice(0, 300);
  else if (audience === 'unfinished_drivers') {
    const [drivers, verifs] = await Promise.all([
      db.collection('users').where('role', '==', 'DRIVER').select().limit(2000).get(),
      db.collection('driver_verifications').select().get(),
    ]);
    const sent = new Set(verifs.docs.map((d) => d.id));
    ids = drivers.docs.filter((d) => !sent.has(d.id)).map((d) => d.id);
  } else if (audience === 'drivers' || audience === 'passengers') {
    const role = audience === 'drivers' ? 'DRIVER' : 'PASSENGER';
    ids = (await db.collection('users').where('role', '==', role).select().limit(2000).get()).docs.map((d) => d.id);
  } else return NextResponse.json({ ok: false, error: 'Audiencia inválida.' }, { status: 400 });

  if (audience !== 'user') {
    const ref = db.collection('system_config').doc('admin_messages');
    const last = Number((await ref.get()).data()?.[`at_${audience}`]) || 0;
    const wait = COOLDOWN_MS - (Date.now() - last);
    if (wait > 0) return NextResponse.json({ ok: false, error: `Ya mandaste un mensaje a este grupo hace poco. Espera ${Math.ceil(wait / 60000)} min.` }, { status: 429 });
    await ref.set({ [`at_${audience}`]: Date.now() }, { merge: true });
  }

  const reachable = await withPush(db, ids);
  const sent = await pushMany(reachable, { title, body: text, tag: `admin-${audience}`, urgent: false });
  await db.collection('admin_messages').add({ audience, title, body: text, targeted: ids.length, reachable: reachable.length, sent, at: Date.now() }).catch(() => {});
  return NextResponse.json({ ok: true, targeted: ids.length, reachable: reachable.length, sent });
}

/** Personas con avisos activados (Web o APK FCM, para elegir a quién mandar la prueba). */
export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });
  const subs = await db.collection('push_subscriptions').get();
  const ids = subs.docs
    .filter((d) => Object.keys(d.data().subs || {}).length > 0 || Object.keys(d.data().fcmTokens || {}).length > 0)
    .map((d) => d.id);
  const users = ids.length ? await db.getAll(...ids.map((u) => db.collection('users').doc(u))) : [];
  return NextResponse.json({
    ok: true,
    people: users.filter((u) => u.exists).map((u) => ({ id: u.id, name: String(u.data()?.name || 'Sin nombre'), role: String(u.data()?.role || '') })),
  });
}
