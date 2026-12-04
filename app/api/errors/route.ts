import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyCaller } from '@/lib/safety';

export const runtime = 'nodejs';

const clip = (v: unknown, n: number) => String(v ?? '').slice(0, n);
const hits = new Map<string, { n: number; at: number }>();

/**
 * Recibe los fallos que la app detecta sola. Sirve también si la persona aún no inició sesión.
 * Se agrupan por "huella" (mismo mensaje y mismo lugar del código = un solo registro con contador).
 */
export async function POST(req: NextRequest) {
  const ip = (req.headers.get('x-forwarded-for') || 'x').split(',')[0].trim();
  const h = hits.get(ip);
  if (h && Date.now() - h.at < 60_000) { if (h.n >= 10) return NextResponse.json({ ok: true }); h.n++; } else hits.set(ip, { n: 1, at: Date.now() });
  if (hits.size > 500) hits.clear();

  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false }, { status: 503 });
  const raw = await req.text();
  if (raw.length > 30_000) return NextResponse.json({ ok: false }, { status: 413 });
  let b: any;
  try { b = JSON.parse(raw); } catch { return NextResponse.json({ ok: false }, { status: 400 }); }

  const uid = await verifyCaller(req);
  const message = clip(b.message, 400);
  const stack = clip(b.stack, 3500);
  if (!message) return NextResponse.json({ ok: false }, { status: 400 });
  const frames = stack.split('\n').slice(0, 3).join('|').replace(/\d+:\d+/g, '').replace(/[?#][^\s)|]*/g, '');
  const fp = createHash('sha1').update(message + '|' + frames).digest('hex').slice(0, 20);
  const crumbs = Array.isArray(b.crumbs) ? b.crumbs.slice(-30).map((c: any) => ({ t: Number(c?.t) || 0, k: clip(c?.k, 5), m: clip(c?.m, 120) })) : [];
  const now = Date.now();

  const ref = db.collection('client_errors').doc(fp);
  const first = !(await ref.get()).exists;
  await ref.set({
    message, stack, source: clip(b.source, 20), extra: clip(b.extra, 600), name: clip(b.name, 60),
    path: clip(b.path, 100), version: clip(b.version, 20), ua: clip(b.ua, 200), online: !!b.online,
    screen: clip(b.screen, 20), standalone: !!b.standalone,
    ctx: { role: clip(b.ctx?.role, 12), tab: clip(b.ctx?.tab, 20), driverState: clip(b.ctx?.driverState, 30), passengerState: clip(b.ctx?.passengerState, 30), region: clip(b.ctx?.region, 20) },
    crumbs, lastUid: uid || '', lastAtMs: now, count: FieldValue.increment(1),
    ...(first ? { firstAtMs: now } : {}),
    ...(uid ? { uids: { [uid]: now } } : {}),
  }, { merge: true });
  return NextResponse.json({ ok: true });
}
