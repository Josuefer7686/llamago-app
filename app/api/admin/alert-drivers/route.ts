import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { isAdminRequest } from '@/lib/adminAuth';
import { driverUids, sendPush } from '@/lib/push';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const COOLDOWN_MS = 5 * 60 * 1000;

/**
 * Botón del panel «Avisar a los conductores»: aviso push (llega aunque tengan la app cerrada) a los
 * conductores de la ciudad que activaron avisos. Máximo 1 cada 5 minutos para no cansarlos.
 */
export async function POST(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  const region = body.region === 'SANTA_CRUZ' ? 'SANTA_CRUZ' : 'RIBERALTA';
  const waiting = Math.max(0, Math.min(99, Math.floor(Number(body.waiting) || 0)));
  const online = Math.max(0, Math.min(999, Math.floor(Number(body.passengersOnline) || 0)));

  const ref = db.collection('system_config').doc('driver_alert');
  const last = Number((await ref.get()).data()?.[`at_${region}`]) || 0;
  const wait = COOLDOWN_MS - (Date.now() - last);
  if (wait > 0) return NextResponse.json({ ok: false, error: `Ya avisaste hace poco. Espera ${Math.ceil(wait / 60000)} min.` }, { status: 429 });

  // Solo conductores de esa ciudad (la última vez que abrieron la app); sin dato = Riberalta
  const all = await driverUids();
  const pres = all.length ? await db.getAll(...all.map((u) => db.collection('presence').doc(u))) : [];
  const regionOf = new Map(pres.map((p) => [p.id, (p.data()?.region as string) || 'RIBERALTA']));
  const targets = all.filter((u) => (regionOf.get(u) || 'RIBERALTA') === region);

  const body2 = waiting > 0
    ? `${waiting} ${waiting === 1 ? 'pasajero espera' : 'pasajeros esperan'} un viaje ahora. Conéctate y tómalo.`
    : online > 0 ? `Hay ${online} ${online === 1 ? 'pasajero conectado' : 'pasajeros conectados'} en la app. ¡Conéctate!` : 'Hay movimiento de pasajeros. ¡Conéctate!';
  const sent = await sendPush(targets, { title: '🚖 Hay pasajeros en LlamaGO', body: body2, tag: 'admin-alert', urgent: true });
  await ref.set({ [`at_${region}`]: Date.now() }, { merge: true });
  return NextResponse.json({ ok: true, sent, drivers: targets.length });
}
