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
      apkSizeMb: 0,
      notes: '',
      highlights: [] as Array<{ icon: string; title: string; subtitle: string }>,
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
    const highlights = Array.isArray(entry.highlights)
      ? entry.highlights
          .map((h: any) => ({
            icon: String(h?.icon || 'spark').trim(),
            title: String(h?.title || '').trim(),
            subtitle: String(h?.subtitle || '').trim(),
          }))
          .filter((h: { title: string }) => h.title.length > 0)
          .slice(0, 6)
      : [];
    const minSupported = Number(entry.minSupportedVersionCode) || 0;
    const latestName = String(entry.versionName || '');
    const clientVer = Number(req.headers.get('x-app-version') || 0);
    const forceUpgradeGate =
      entry.force === true && minSupported > 0 && clientVer > 0 && clientVer < minSupported;

    return NextResponse.json(
      {
        ok: true,
        versionCode: Number(entry.versionCode) || 0,
        minSupportedVersionCode: minSupported,
        versionName: latestName,
        apkUrl: String(entry.apkUrl || ''),
        apkSizeMb: Number(entry.apkSizeMb) > 0 ? Number(entry.apkSizeMb) : 0,
        notes: String(entry.notes || ''),
        highlights,
        force: entry.force === true,
        config: {
          configVersion: Number(cfg.configVersion) || 1,
          announcement: String(cfg.announcement || ''),
          maintenance: cfg.maintenance === true || forceUpgradeGate,
          maintenanceMessage: forceUpgradeGate
            ? `Hay una nueva versión obligatoria de LlamaGO (${latestName ? `v${latestName}` : 'actualizada'}) en Google Play Store. Actualízala ahora para continuar usando la app.`
            : String(cfg.maintenanceMessage || ''),
          countdownSeconds: Number(cfg.countdownSeconds) >= 10 && Number(cfg.countdownSeconds) <= 60 ? Number(cfg.countdownSeconds) : 15,
          alarmSoundUrl: String(cfg.alarmSoundUrl || ''),
          terminalEnabled: cfg.terminalEnabled === true,
          promoBannerText: String(cfg.promoBannerText || ''),
          waitingMessages,
        },
      },
      { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=180', Vary: 'x-app-version' } },
    );
  } catch {
    return NextResponse.json({
      ok: true,
      versionCode: 0,
      minSupportedVersionCode: 0,
      versionName: '',
      apkUrl: '',
      apkSizeMb: 0,
      notes: '',
      highlights: [] as Array<{ icon: string; title: string; subtitle: string }>,
      force: false,
      config: emptyConfig,
    });
  }
}
