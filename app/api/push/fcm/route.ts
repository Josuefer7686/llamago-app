import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyCaller } from '@/lib/safety';
import { subId } from '@/lib/push';

export const runtime = 'nodejs';

/** Guarda el token FCM de un teléfono Android nativo (APK Flutter) para recibir avisos con la app cerrada. */
export async function POST(req: NextRequest) {
  const uid = await verifyCaller(req);
  if (!uid) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false }, { status: 503 });

  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false }, { status: 400 }); }
  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  if (token.length < 20 || token.length > 500) {
    return NextResponse.json({ ok: false, error: 'Token FCM inválido' }, { status: 400 });
  }

  const now = Date.now();
  await db.collection('push_subscriptions').doc(uid).set(
    {
      fcmTokens: {
        [subId(token)]: { token, platform: 'android', at: now },
      },
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  // Registrar en el perfil que este usuario usa la APK Android (y su versión si la envía)
  const rawVc = Number(body?.versionCode);
  const userPatch: Record<string, any> = {
    lastPlatform: 'android_apk',
    fcmRegisteredAt: now,
  };
  if (Number.isFinite(rawVc) && rawVc > 0) userPatch.lastVersionCode = Math.floor(rawVc);
  if (typeof body?.appVersion === 'string' && body.appVersion.trim()) {
    userPatch.lastAppVersion = body.appVersion.trim().slice(0, 20);
  }
  await db.collection('users').doc(uid).update(userPatch).catch(() => {});

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const uid = await verifyCaller(req);
  if (!uid) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  if (token) {
    await db.collection('push_subscriptions').doc(uid).update({
      [`fcmTokens.${subId(token)}`]: FieldValue.delete(),
    }).catch(() => {});
  }
  return NextResponse.json({ ok: true });
}
