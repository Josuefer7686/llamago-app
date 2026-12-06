import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Devuelve la última versión disponible de la APK Android (Conductor o Pasajero).
 * Se configura desde Firestore en `system_config/app_updates` (campos `driver` y `passenger`):
 * {
 *   driver: { versionCode: 4, versionName: "1.0.3", apkUrl: "https://...", notes: "...", force: false },
 *   passenger: { versionCode: 4, versionName: "1.0.3", apkUrl: "https://...", notes: "...", force: false }
 * }
 */
export async function GET(req: NextRequest) {
  const app = req.nextUrl.searchParams.get('app') === 'passenger' ? 'passenger' : 'driver';
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ ok: true, versionCode: 0, versionName: '', apkUrl: '', notes: '', force: false });
  }
  try {
    const snap = await db.collection('system_config').doc('app_updates').get();
    const entry = snap.exists ? (snap.data()?.[app] as Record<string, any> | undefined) : undefined;
    return NextResponse.json(
      {
        ok: true,
        versionCode: Number(entry?.versionCode) || 0,
        versionName: String(entry?.versionName || ''),
        apkUrl: String(entry?.apkUrl || ''),
        notes: String(entry?.notes || ''),
        force: entry?.force === true,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return NextResponse.json({ ok: true, versionCode: 0, versionName: '', apkUrl: '', notes: '', force: false });
  }
}
