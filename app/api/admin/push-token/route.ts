import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { getAdminSession } from '@/lib/adminAuth';
import { ADMIN_PUSH_COLLECTION, hashPushToken } from '@/lib/adminPush';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/push-token
 * Registra el token FCM del teléfono Android del Admin (Fernando) o Manager (Eric).
 * Se invoca automáticamente desde el WebView Bridge de `llamago_admin_flutter` tras el login.
 */
export async function POST(req: NextRequest) {
  const session = getAdminSession(req);
  if (!session) return NextResponse.json({ ok: false }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'JSON inválido' }, { status: 400 });
  }

  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  if (token.length < 20 || token.length > 500) {
    return NextResponse.json({ ok: false, error: 'Token FCM inválido' }, { status: 400 });
  }

  const docId = hashPushToken(token);
  const now = Date.now();
  await db.collection(ADMIN_PUSH_COLLECTION).doc(docId).set(
    {
      token,
      role: session.role,
      user: session.user,
      name: session.name,
      platform: typeof body?.platform === 'string' ? body.platform.slice(0, 30) : 'android_admin_apk',
      updatedAtMs: now,
    },
    { merge: true },
  );

  return NextResponse.json({ ok: true, id: docId, role: session.role, user: session.user });
}

/**
 * DELETE /api/admin/push-token
 * Elimina el token FCM al cerrar sesión para no recibir avisos deslogueado.
 */
export async function DELETE(req: NextRequest) {
  const session = getAdminSession(req);
  if (!session) return NextResponse.json({ ok: false }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false }, { status: 503 });

  const body = await req.json().catch(() => ({}));
  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  if (token.length >= 20) {
    await db.collection(ADMIN_PUSH_COLLECTION).doc(hashPushToken(token)).delete().catch(() => {});
  }

  return NextResponse.json({ ok: true });
}
