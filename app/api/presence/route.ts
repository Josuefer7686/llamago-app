import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyCaller } from '@/lib/safety';
import { hourKey } from '@/lib/boliviaTime';

export const runtime = 'nodejs';

/**
 * Latido de "estoy en la app" (cada ~60 s mientras la pantalla está visible).
 * Sirve para que el panel muestre cuántos pasajeros/conductores hay en línea y a qué horas.
 * Solo servidor: `presence` y `presence_hours` no son legibles desde los teléfonos.
 */
export async function POST(req: NextRequest) {
  const uid = await verifyCaller(req);
  if (!uid) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false }, { status: 503 });
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false }, { status: 400 }); }
  const role = body?.role === 'DRIVER' ? 'DRIVER' : 'PASSENGER';
  const region = body?.region === 'SANTA_CRUZ' ? 'SANTA_CRUZ' : 'RIBERALTA';
  const ua = (req.headers.get('user-agent') || '').toLowerCase();
  const isApk = body?.platform === 'android_apk' || ua.startsWith('dart/');
  const platform = isApk ? 'android_apk' : 'web';
  const rawVc = Number(body?.versionCode);
  // Solo la APK v1.0.4+ llama a /api/presence desde Dart; si no envía versionCode explícito, es v1.0.4 (code 5)
  const versionCode = Number.isFinite(rawVc) && rawVc > 0 ? Math.floor(rawVc) : (isApk ? 5 : 0);
  const appVersion = typeof body?.appVersion === 'string' && body.appVersion.trim()
    ? body.appVersion.trim().slice(0, 20)
    : (isApk ? '1.0.4' : '');

  const now = Date.now();
  const ref = db.collection('presence').doc(uid);
  const prev = (await ref.get()).data();
  // Ubicación (solo la ve el dueño en /admin → Mapa en vivo); sin GPS se guarda sin ella
  const lat = Number(body?.lat), lng = Number(body?.lng);
  const hasLoc = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  const presPayload: Record<string, any> = {
    role,
    region,
    at: now,
    platform,
    ...(isApk ? { appVersion, versionCode } : {}),
    ...(hasLoc ? { lat, lng } : {}),
  };
  await ref.set(presPayload);

  // Actualizar metadatos de plataforma/versión en users/{uid} solo cuando cambia o una vez por hora (evita escrituras de más)
  const hourChanged = !prev || hourKey(Number(prev.at) || 0) !== hourKey(now);
  const metaChanged = !prev || prev.platform !== platform || (isApk && (Number(prev.versionCode || 0) !== versionCode || prev.appVersion !== appVersion));
  if (hourChanged || metaChanged) {
    const userPatch: Record<string, any> = { lastPlatform: platform, lastSeenAt: now };
    if (isApk) {
      userPatch.lastAppVersion = appVersion;
      userPatch.lastVersionCode = versionCode;
    }
    await db.collection('users').doc(uid).update(userPatch).catch(() => {});
  }

  // Una marca por persona y por hora (solo cuando cambia la hora: pocas escrituras)
  if (hourChanged) {
    await db.collection('presence_hours').doc(hourKey(now)).set(
      { ms: now, [`${role === 'DRIVER' ? 'd' : 'p'}_${region}`]: { [uid]: true } },
      { merge: true },
    );
  }
  return NextResponse.json({ ok: true });
}
