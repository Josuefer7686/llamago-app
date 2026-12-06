import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Devuelve:
 * 1. Actualización pesada (APK): versionCode, versionName, apkUrl, notes, force.
 * 2. Actualización liviana en caliente (sin reinstalar APK): `config`
 *    - announcement: aviso silencioso dentro de la app
 *    - maintenance / maintenanceMessage: pausa ordenada
 *    - countdownSeconds: segundos para aceptar viaje
 *    - alarmSoundUrl: URL .wav/.mp3 si se quiere cambiar el sonido sin compilar
 */
export async function GET(req: NextRequest) {
  const app = req.nextUrl.searchParams.get('app') === 'passenger' ? 'passenger' : 'driver';
  const db = getAdminDb();
  const emptyConfig = {
    configVersion: 1,
    announcement: '',
    maintenance: false,
    maintenanceMessage: '',
    countdownSeconds: 15,
    alarmSoundUrl: '',
    terminalEnabled: false,
    promoBannerText: '',
    waitingMessages: [] as string[],
  };
  if (!db) {
    return NextResponse.json({
      ok: true,
      versionCode: 0,
      minSupportedVersionCode: 0,
      versionName: '',
      apkUrl: '',
      notes: '',
      force: false,
      config: emptyConfig,
    });
  }
  try {
    const snap = await db.collection('system_config').doc('app_updates').get();
    const root = snap.exists ? (snap.data() as Record<string, any>) : {};
    const entry = (root?.[app] as Record<string, any> | undefined) || {};
    const cfg = (entry.config as Record<string, any> | undefined) || (root?.config as Record<string, any> | undefined) || {};
    const waitingMessages = Array.isArray(cfg.waitingMessages)
      ? cfg.waitingMessages.map((x: any) => String(x || '').trim()).filter(Boolean).slice(0, 10)
      : [];
    return NextResponse.json(
      {
        ok: true,
        versionCode: Number(entry.versionCode) || 0,
        minSupportedVersionCode: Number(entry.minSupportedVersionCode) || 0,
        versionName: String(entry.versionName || ''),
        apkUrl: String(entry.apkUrl || ''),
        notes: String(entry.notes || ''),
        force: entry.force === true,
        config: {
          configVersion: Number(cfg.configVersion) || 1,
          announcement: String(cfg.announcement || ''),
          maintenance: cfg.maintenance === true,
          maintenanceMessage: String(cfg.maintenanceMessage || ''),
          countdownSeconds: Number(cfg.countdownSeconds) >= 10 && Number(cfg.countdownSeconds) <= 60 ? Number(cfg.countdownSeconds) : 15,
          alarmSoundUrl: String(cfg.alarmSoundUrl || ''),
          terminalEnabled: cfg.terminalEnabled === true,
          promoBannerText: String(cfg.promoBannerText || ''),
          waitingMessages,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return NextResponse.json({
      ok: true,
      versionCode: 0,
      minSupportedVersionCode: 0,
      versionName: '',
      apkUrl: '',
      notes: '',
      force: false,
      config: emptyConfig,
    });
  }
}
