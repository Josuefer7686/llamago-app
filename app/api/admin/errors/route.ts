import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { isAdminRequest } from '@/lib/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Lista de fallos automáticos de la app (más recientes primero). */
export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });
  const snap = await db.collection('client_errors').orderBy('lastAtMs', 'desc').limit(100).get();
  const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
  const uids = [...new Set(rows.flatMap((r) => Object.keys(r.uids || {})).concat(rows.map((r) => r.lastUid).filter(Boolean)))].slice(0, 200);
  const users = uids.length ? await db.getAll(...uids.map((u) => db.collection('users').doc(u))) : [];
  const names: Record<string, string> = {};
  users.forEach((u, i) => { const x: any = u.data(); names[uids[i]] = x?.name || 'Sin nombre'; });
  const items = rows.map((r) => ({
    id: r.id, message: r.message, stack: r.stack, source: r.source, extra: r.extra, path: r.path, version: r.version,
    ua: r.ua, online: r.online, screen: r.screen, standalone: r.standalone, ctx: r.ctx, crumbs: r.crumbs || [],
    count: r.count || 1, firstAtMs: r.firstAtMs || r.lastAtMs, lastAtMs: r.lastAtMs,
    people: Object.keys(r.uids || {}).map((u) => names[u] || 'Sin nombre'),
    lastName: r.lastUid ? names[r.lastUid] || 'Sin nombre' : 'Sin sesión iniciada',
  }));
  return NextResponse.json({ ok: true, items });
}

/** Borra un fallo ya revisado (?id=) o todos (?all=1). */
export async function DELETE(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false }, { status: 503 });
  const id = req.nextUrl.searchParams.get('id');
  if (id) { await db.collection('client_errors').doc(id).delete(); return NextResponse.json({ ok: true }); }
  if (req.nextUrl.searchParams.get('all') === '1') {
    const snap = await db.collection('client_errors').limit(400).get();
    const batch = db.batch(); snap.docs.forEach((d) => batch.delete(d.ref)); await batch.commit();
    return NextResponse.json({ ok: true, deleted: snap.size });
  }
  return NextResponse.json({ ok: false }, { status: 400 });
}
