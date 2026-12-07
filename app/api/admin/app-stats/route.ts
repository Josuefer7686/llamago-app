import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { isAdminRequest } from '@/lib/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ONLINE_MS = 3 * 60 * 1000;
const LATEST_VERSION_CODE_FLOOR = 5; // v1.0.4

type BucketKey = 'apkLatest' | 'apkOld' | 'web';

interface BucketStats {
  total: number;
  drivers: number;
  passengers: number;
  onlineNow: number;
}

interface UserRow {
  id: string;
  name: string;
  phone: string;
  role: 'DRIVER' | 'PASSENGER';
  appVersion: string;
  lastSeenAt: number | null;
  onlineNow: boolean;
}

/**
 * Estadísticas de adopción de la App (APK última versión vs APK anterior vs Web).
 * Solo lectura para /admin → Resumen.
 */
export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });

  const now = Date.now();
  const [usersSnap, subsSnap, onlineSnap, presSnap, updSnap] = await Promise.all([
    db.collection('users').select(
      'name',
      'phone',
      'role',
      'lastPlatform',
      'lastAppVersion',
      'lastVersionCode',
      'lastSeenAt',
      'fcmRegisteredAt',
    ).get(),
    db.collection('push_subscriptions').get(),
    db.collection('online_drivers').select('platform', 'lastActive', 'connectedAtMs').get(),
    db.collection('presence').get(),
    db.collection('system_config').doc('app_updates').get(),
  ]);

  const updRoot = updSnap.exists ? (updSnap.data() as Record<string, any>) : {};
  const driverCfgCode = Number(updRoot?.driver?.versionCode) || 0;
  const passengerCfgCode = Number(updRoot?.passenger?.versionCode) || driverCfgCode;
  const driverLatestCode = Math.max(LATEST_VERSION_CODE_FLOOR, driverCfgCode);
  const passengerLatestCode = Math.max(LATEST_VERSION_CODE_FLOOR, passengerCfgCode);
  const latestVersionCode = Math.max(driverLatestCode, passengerLatestCode);
  const latestVersionName = driverCfgCode >= LATEST_VERSION_CODE_FLOOR && updRoot?.driver?.versionName
    ? String(updRoot.driver.versionName)
    : (passengerCfgCode >= LATEST_VERSION_CODE_FLOOR && updRoot?.passenger?.versionName
      ? String(updRoot.passenger.versionName)
      : '1.0.4');

  const fcmByUid = new Map<string, number>();
  subsSnap.forEach((d) => {
    const x = d.data() as Record<string, any>;
    const tokens = Object.values(x.fcmTokens || {}) as Array<{ at?: number }>;
    if (tokens.length > 0) {
      const maxAt = Math.max(...tokens.map((t) => Number(t?.at) || 0));
      fcmByUid.set(d.id, maxAt);
    }
  });

  const onlineByUid = new Map<string, { platform: string; lastMs: number; fresh: boolean }>();
  onlineSnap.forEach((d) => {
    const x = d.data() as Record<string, any>;
    const lastMs = typeof x.lastActive?.toMillis === 'function'
      ? x.lastActive.toMillis()
      : (Number(x.connectedAtMs) || 0);
    onlineByUid.set(d.id, {
      platform: String(x.platform || ''),
      lastMs,
      fresh: lastMs > 0 && now - lastMs <= ONLINE_MS,
    });
  });

  const presByUid = new Map<string, { at: number; platform: string; versionCode: number; appVersion: string; fresh: boolean }>();
  presSnap.forEach((d) => {
    const x = d.data() as Record<string, any>;
    const at = Number(x.at) || 0;
    presByUid.set(d.id, {
      at,
      platform: String(x.platform || ''),
      versionCode: Number(x.versionCode) || 0,
      appVersion: String(x.appVersion || ''),
      fresh: at > 0 && now - at <= ONLINE_MS,
    });
  });

  const emptyBucket = (): BucketStats => ({ total: 0, drivers: 0, passengers: 0, onlineNow: 0 });
  const counts: Record<BucketKey, BucketStats> = {
    apkLatest: emptyBucket(),
    apkOld: emptyBucket(),
    web: emptyBucket(),
  };
  const lists: Record<BucketKey, UserRow[]> = {
    apkLatest: [],
    apkOld: [],
    web: [],
  };

  usersSnap.forEach((d) => {
    const u = d.data() as Record<string, any>;
    const role: 'DRIVER' | 'PASSENGER' = u.role === 'DRIVER' ? 'DRIVER' : 'PASSENGER';
    const pres = presByUid.get(d.id);
    const onl = onlineByUid.get(d.id);
    const fcmAt = fcmByUid.get(d.id) ?? 0;

    const uVc = Number(u.lastVersionCode) || 0;
    const pVc = pres?.versionCode || 0;
    const versionCode = Math.max(uVc, pVc);
    const resolvedAppVersion = pVc >= uVc
      ? String(pres?.appVersion || u.lastAppVersion || '')
      : String(u.lastAppVersion || pres?.appVersion || '');
    const roleLatestCode = role === 'DRIVER' ? driverLatestCode : passengerLatestCode;
    const hasApkSignal =
      versionCode > 0 ||
      u.lastPlatform === 'android_apk' ||
      pres?.platform === 'android_apk' ||
      fcmAt > 0 ||
      onl?.platform === 'android_flutter';

    let bucket: BucketKey;
    let appVersion = '';
    if (versionCode >= roleLatestCode) {
      bucket = 'apkLatest';
      appVersion = resolvedAppVersion || latestVersionName;
    } else if (hasApkSignal) {
      bucket = 'apkOld';
      appVersion = resolvedAppVersion || (fcmAt > 0 ? 'v1.0.2–1.0.3' : 'v1.0.0–1.0.1');
    } else {
      bucket = 'web';
      appVersion = 'Web';
    }

    const onlineNow = Boolean(pres?.fresh || onl?.fresh);
    const lastSeenCandidates = [
      Number(u.lastSeenAt) || 0,
      pres?.at || 0,
      onl?.lastMs || 0,
      fcmAt,
      Number(u.fcmRegisteredAt) || 0,
    ].filter((n) => n > 0);
    const lastSeenAt = lastSeenCandidates.length ? Math.max(...lastSeenCandidates) : null;

    const b = counts[bucket];
    b.total++;
    if (role === 'DRIVER') b.drivers++;
    else b.passengers++;
    if (onlineNow) b.onlineNow++;

    lists[bucket].push({
      id: d.id,
      name: String(u.name || 'Sin nombre'),
      phone: String(u.phone || ''),
      role,
      appVersion,
      lastSeenAt,
      onlineNow,
    });
  });

  const sortRows = (rows: UserRow[]) =>
    rows.sort((a, b) => {
      if (a.onlineNow !== b.onlineNow) return a.onlineNow ? -1 : 1;
      if (a.role !== b.role) return a.role === 'DRIVER' ? -1 : 1;
      return (b.lastSeenAt || 0) - (a.lastSeenAt || 0);
    });

  return NextResponse.json({
    ok: true,
    at: now,
    latestVersionName,
    latestVersionCode,
    totalUsers: usersSnap.size,
    counts,
    lists: {
      apkLatest: sortRows(lists.apkLatest).slice(0, 60),
      apkOld: sortRows(lists.apkOld).slice(0, 60),
      web: sortRows(lists.web).slice(0, 60),
    },
  });
}
