import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { isAdminRequest } from '@/lib/adminAuth';
import { BOLIVIA_OFFSET_MS } from '@/lib/boliviaTime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DAY_MS = 86_400_000;
const ONLINE_MS = 3 * 60 * 1000;
const CACHE_TTL_MS = 60_000;

/** Inicio del contador consecutivo de prueba cerrada en Play Console (22 dic = 11 días cerrados: 11–21 dic). */
const PLAY_TEST_START = '2026-12-11';
const TARGET_DAYS = 14;
const TARGET_DAILY_USERS = 12;
const PLAY_MIN_VC = 16; // v1.0.15+ (serie subida a Play Store Closed Testing)
const LATEST_VC = 20;   // v1.0.19

const MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const dayKeyBolivia = (ms: number) => new Date(ms + BOLIVIA_OFFSET_MS).toISOString().slice(0, 10);
const dayStartUtcMs = (day: string) => Date.parse(`${day}T00:00:00.000Z`) - BOLIVIA_OFFSET_MS;
const addDays = (day: string, delta: number) => {
  const d = new Date(Date.parse(`${day}T12:00:00.000Z`) + delta * DAY_MS);
  return d.toISOString().slice(0, 10);
};
const fmtShortDay = (day: string) => {
  const [, m, d] = day.split('-').map(Number);
  return `${d} ${MONTHS_ES[(m - 1 + 12) % 12]}`;
};

type ScopeKey = 'play' | 'v19' | 'all';

interface DayBucket {
  total: number;
  passengers: number;
  drivers: number;
  meets12: boolean;
}

interface DayRow {
  date: string;
  label: string;
  inTestWindow: boolean;
  isToday: boolean;
  isCompleted: boolean;
  hoursLogged: number;
  all: DayBucket;
  play: DayBucket;
  v19: DayBucket;
  orders: {
    rides: number;
    deliveries: number;
    errands: number;
    total: number;
  };
}

interface ScoreBreakdownItem {
  id: string;
  label: string;
  detail: string;
  points: number;
  max: number;
  ok: boolean;
}

interface ScopeScore {
  percent: number;
  label: string;
  tone: 'good' | 'warn' | 'bad';
  daysMeeting12: number;
  completedDays: number;
  streakDays: number;
  avgLast3: number;
  avgLast7: number;
  breakdown: ScoreBreakdownItem[];
}

interface CachedPayload {
  at: number;
  data: Record<string, unknown>;
}

let memoryCache: CachedPayload | null = null;

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

function buildScore(
  days: DayRow[],
  scope: ScopeKey,
  completedDaysInWindow: number,
  testerPoolCount: number,
  totalOrders: number,
): ScopeScore {
  const inWindowCompleted = days.filter((d) => d.inTestWindow && d.isCompleted);
  const daysMeeting12 = inWindowCompleted.filter((d) => d[scope].meets12).length;

  let streakDays = 0;
  for (let i = inWindowCompleted.length - 1; i >= 0; i--) {
    if (inWindowCompleted[i][scope].meets12) streakDays++;
    else break;
  }

  const last3 = inWindowCompleted.slice(-3);
  const last7 = inWindowCompleted.slice(-7);
  const avgLast3 = last3.length ? round1(last3.reduce((a, d) => a + d[scope].total, 0) / last3.length) : 0;
  const avgLast7 = last7.length ? round1(last7.reduce((a, d) => a + d[scope].total, 0) / last7.length) : 0;

  const daysPts = round1((Math.min(completedDaysInWindow, TARGET_DAYS) / TARGET_DAYS) * 25);
  const dailyPts = inWindowCompleted.length
    ? round1((daysMeeting12 / inWindowCompleted.length) * 35)
    : 0;

  let poolPts = 0;
  if (testerPoolCount >= 20) poolPts = 20;
  else if (testerPoolCount >= TARGET_DAILY_USERS) {
    poolPts = round1(15 + ((testerPoolCount - TARGET_DAILY_USERS) / (20 - TARGET_DAILY_USERS)) * 5);
  } else {
    poolPts = round1((testerPoolCount / TARGET_DAILY_USERS) * 15);
  }

  const trendPts = round1(Math.min(1, avgLast3 / TARGET_DAILY_USERS) * 10);
  const ordersPts = round1(Math.min(1, totalOrders / 30) * 10);

  const percent = Math.max(0, Math.min(100, Math.round(daysPts + dailyPts + poolPts + trendPts + ordersPts)));
  const tone: 'good' | 'warn' | 'bad' = percent >= 80 ? 'good' : percent >= 55 ? 'warn' : 'bad';
  const label =
    percent >= 88
      ? 'Muy alta · listo para solicitar al día 14'
      : percent >= 75
        ? 'Buena probabilidad de aprobar'
        : percent >= 55
          ? 'Moderada · conviene empujar uso estos días'
          : 'Riesgo alto · falta actividad diaria';

  const poolLabel =
    scope === 'play'
      ? 'Base con app de Play Store (1.0.15+)'
      : scope === 'v19'
        ? 'Base actualizada a v1.0.19'
        : 'Base activa total (App + Web)';

  return {
    percent,
    label,
    tone,
    daysMeeting12,
    completedDays: inWindowCompleted.length,
    streakDays,
    avgLast3,
    avgLast7,
    breakdown: [
      {
        id: 'days',
        label: 'Días consecutivos en la prueba',
        detail: `${Math.min(completedDaysInWindow, TARGET_DAYS)} de ${TARGET_DAYS} días cerrados`,
        points: daysPts,
        max: 25,
        ok: completedDaysInWindow >= TARGET_DAYS,
      },
      {
        id: 'daily',
        label: 'Días con ≥ 12 personas activas',
        detail: `${daysMeeting12} de ${inWindowCompleted.length} días cerrados cumplieron la meta`,
        points: dailyPts,
        max: 35,
        ok: inWindowCompleted.length > 0 && daysMeeting12 >= inWindowCompleted.length - 1,
      },
      {
        id: 'pool',
        label: poolLabel,
        detail: `${testerPoolCount} usuarios únicos detectados (mínimo 12)`,
        points: poolPts,
        max: 20,
        ok: testerPoolCount >= TARGET_DAILY_USERS,
      },
      {
        id: 'trend',
        label: 'Promedio últimos 3 días cerrados',
        detail: `${avgLast3} personas/día (meta: ≥ ${TARGET_DAILY_USERS})`,
        points: trendPts,
        max: 10,
        ok: avgLast3 >= TARGET_DAILY_USERS,
      },
      {
        id: 'orders',
        label: 'Actividad real (viajes, delivery y mandados)',
        detail: `${totalOrders} pedidos registrados durante la prueba`,
        points: ordersPts,
        max: 10,
        ok: totalOrders >= 15,
      },
    ],
  };
}

/**
 * Informe diario de uso y probabilidad estimada de aprobar la prueba cerrada de Google Play.
 * Solo lectura, con caché en memoria de 60 s para cuidar la cuota de Firestore y CPU.
 */
export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const forceRefresh = req.nextUrl.searchParams.get('refresh') === '1';
  const now = Date.now();
  if (!forceRefresh && memoryCache && now - memoryCache.at < CACHE_TTL_MS) {
    return NextResponse.json({ ...memoryCache.data, cached: true });
  }

  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false, error: 'Firebase Admin sin configurar' }, { status: 503 });

  const testStartMs = dayStartUtcMs(PLAY_TEST_START);

  try {
    const [hoursSnap, presSnap, onlineSnap, ridesSnap, delSnap, errSnap, testersSnap] = await Promise.all([
      db.collection('presence_hours').get(),
      db.collection('presence').select('role', 'platform', 'versionCode', 'appVersion', 'at').get(),
      db.collection('online_drivers').select('lastActive', 'connectedAtMs').get(),
      db.collection('rides').where('createdAtMs', '>=', testStartMs).select('createdAtMs').get(),
      db.collection('delivery_orders').where('createdAtMs', '>=', testStartMs).select('createdAtMs').get(),
      db.collection('errand_orders').where('createdAtMs', '>=', testStartMs).select('createdAtMs').get(),
      db.collection('play_testers').select('playClicks').get(),
    ]);

    const today = dayKeyBolivia(now);
    const targetEndDate = addDays(PLAY_TEST_START, TARGET_DAYS); // 2026-12-25

    // Mapa uid -> metadatos más recientes conocidos en `presence`
    const presByUid = new Map<string, { role: 'DRIVER' | 'PASSENGER'; vc: number; platform: string; at: number }>();
    let playUsersTotal = 0;
    let playUsersDrivers = 0;
    let playUsersPassengers = 0;
    let v19UsersTotal = 0;
    let v19UsersDrivers = 0;
    let v19UsersPassengers = 0;

    const onlineAllD = new Set<string>();
    const onlineAllP = new Set<string>();
    const onlinePlay = new Set<string>();

    presSnap.forEach((d) => {
      const x = d.data() as Record<string, any>;
      const role: 'DRIVER' | 'PASSENGER' = x.role === 'DRIVER' ? 'DRIVER' : 'PASSENGER';
      const vc = Number(x.versionCode) || 0;
      const platform = String(x.platform || 'unknown');
      const at = Number(x.at) || 0;
      presByUid.set(d.id, { role, vc, platform, at });

      if (vc >= PLAY_MIN_VC) {
        playUsersTotal++;
        if (role === 'DRIVER') playUsersDrivers++;
        else playUsersPassengers++;
      }
      if (vc >= LATEST_VC) {
        v19UsersTotal++;
        if (role === 'DRIVER') v19UsersDrivers++;
        else v19UsersPassengers++;
      }
      if (at > 0 && now - at <= ONLINE_MS) {
        if (role === 'DRIVER') onlineAllD.add(d.id);
        else onlineAllP.add(d.id);
        if (vc >= PLAY_MIN_VC) onlinePlay.add(d.id);
      }
    });

    onlineSnap.forEach((d) => {
      const x = d.data() as Record<string, any>;
      const last = typeof x.lastActive?.toMillis === 'function' ? x.lastActive.toMillis() : (Number(x.connectedAtMs) || 0);
      if (!last || now - last > ONLINE_MS) return;
      onlineAllD.add(d.id);
      onlineAllP.delete(d.id);
      if ((presByUid.get(d.id)?.vc || 0) >= PLAY_MIN_VC) onlinePlay.add(d.id);
    });

    // Agrupar `presence_hours` por día de Bolivia
    type Acc = {
      hours: number;
      allP: Set<string>;
      allD: Set<string>;
      playP: Set<string>;
      playD: Set<string>;
      v19P: Set<string>;
      v19D: Set<string>;
    };
    const byDay = new Map<string, Acc>();
    const ensure = (day: string): Acc => {
      let a = byDay.get(day);
      if (!a) {
        a = {
          hours: 0,
          allP: new Set(),
          allD: new Set(),
          playP: new Set(),
          playD: new Set(),
          v19P: new Set(),
          v19D: new Set(),
        };
        byDay.set(day, a);
      }
      return a;
    };

    let earliestDay = PLAY_TEST_START;
    const uniqueAllP = new Set<string>();
    const uniqueAllD = new Set<string>();
    const uniquePlayP = new Set<string>();
    const uniquePlayD = new Set<string>();
    const uniqueV19P = new Set<string>();
    const uniqueV19D = new Set<string>();

    hoursSnap.forEach((doc) => {
      const day = doc.id.slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
      if (day < earliestDay) earliestDay = day;
      const acc = ensure(day);
      acc.hours++;
      const x = doc.data() as Record<string, any>;
      const inTest = day >= PLAY_TEST_START && day <= today;

      for (const [k, v] of Object.entries(x)) {
        if (!v || typeof v !== 'object') continue;
        const isDriver = k.startsWith('d_');
        const isPassenger = k.startsWith('p_');
        if (!isDriver && !isPassenger) continue;

        for (const uid of Object.keys(v)) {
          const vc = presByUid.get(uid)?.vc || 0;
          if (isDriver) {
            acc.allD.add(uid);
            if (vc >= PLAY_MIN_VC) acc.playD.add(uid);
            if (vc >= LATEST_VC) acc.v19D.add(uid);
            if (inTest) {
              uniqueAllD.add(uid);
              if (vc >= PLAY_MIN_VC) uniquePlayD.add(uid);
              if (vc >= LATEST_VC) uniqueV19D.add(uid);
            }
          } else {
            acc.allP.add(uid);
            if (vc >= PLAY_MIN_VC) acc.playP.add(uid);
            if (vc >= LATEST_VC) acc.v19P.add(uid);
            if (inTest) {
              uniqueAllP.add(uid);
              if (vc >= PLAY_MIN_VC) uniquePlayP.add(uid);
              if (vc >= LATEST_VC) uniqueV19P.add(uid);
            }
          }
        }
      }
    });

    // Agrupar pedidos por día
    const ordersByDay = new Map<string, { rides: number; deliveries: number; errands: number }>();
    const bumpOrder = (ms: unknown, kind: 'rides' | 'deliveries' | 'errands') => {
      const n = Number(ms) || 0;
      if (n <= 0) return;
      const day = dayKeyBolivia(n);
      const cur = ordersByDay.get(day) || { rides: 0, deliveries: 0, errands: 0 };
      cur[kind]++;
      ordersByDay.set(day, cur);
    };
    ridesSnap.forEach((d) => bumpOrder(d.data().createdAtMs, 'rides'));
    delSnap.forEach((d) => bumpOrder(d.data().createdAtMs, 'deliveries'));
    errSnap.forEach((d) => bumpOrder(d.data().createdAtMs, 'errands'));

    // Construir serie diaria continua desde earliestDay hasta today
    const makeBucket = (pSet: Set<string>, dSet: Set<string>): DayBucket => {
      const total = new Set([...pSet, ...dSet]).size;
      return {
        total,
        passengers: pSet.size,
        drivers: dSet.size,
        meets12: total >= TARGET_DAILY_USERS,
      };
    };

    const daily: DayRow[] = [];
    for (let day = earliestDay; day <= today; day = addDays(day, 1)) {
      const acc = byDay.get(day) || {
        hours: 0,
        allP: new Set<string>(),
        allD: new Set<string>(),
        playP: new Set<string>(),
        playD: new Set<string>(),
        v19P: new Set<string>(),
        v19D: new Set<string>(),
      };
      const ord = ordersByDay.get(day) || { rides: 0, deliveries: 0, errands: 0 };
      daily.push({
        date: day,
        label: fmtShortDay(day),
        inTestWindow: day >= PLAY_TEST_START,
        isToday: day === today,
        isCompleted: day < today,
        hoursLogged: acc.hours,
        all: makeBucket(acc.allP, acc.allD),
        play: makeBucket(acc.playP, acc.playD),
        v19: makeBucket(acc.v19P, acc.v19D),
        orders: {
          ...ord,
          total: ord.rides + ord.deliveries + ord.errands,
        },
      });
    }

    const completedDaysInWindow = daily.filter((d) => d.inTestWindow && d.isCompleted).length;
    const daysLeft = Math.max(0, TARGET_DAYS - completedDaysInWindow);
    const totalOrders = ridesSnap.size + delSnap.size + errSnap.size;

    const uniqueAllTotal = new Set([...uniqueAllP, ...uniqueAllD]).size;
    const uniquePlayTotal = new Set([...uniquePlayP, ...uniquePlayD]).size;
    const uniqueV19Total = new Set([...uniqueV19P, ...uniqueV19D]).size;

    const scores: Record<ScopeKey, ScopeScore> = {
      play: buildScore(daily, 'play', completedDaysInWindow, playUsersTotal, totalOrders),
      v19: buildScore(daily, 'v19', completedDaysInWindow, v19UsersTotal, totalOrders),
      all: buildScore(daily, 'all', completedDaysInWindow, uniqueAllTotal, totalOrders),
    };

    // Consejos concretos basados en los datos reales
    const todayRow = daily.find((d) => d.isToday);
    const tips: string[] = [];
    if (daysLeft > 0) {
      tips.push(`Faltan ${daysLeft} ${daysLeft === 1 ? 'día cerrado' : 'días cerrados'} para llegar a 14/14 (meta: ${fmtShortDay(targetEndDate)}).`);
    } else {
      tips.push('Ya se cumplieron los 14 días cerrados. Revisa Play Console para enviar la solicitud a producción.');
    }
    if (todayRow && !todayRow.play.meets12) {
      const falta = Math.max(0, TARGET_DAILY_USERS - todayRow.play.total);
      tips.push(`Hoy van ${todayRow.play.total} personas de Play Store activas; pide a ${falta} más que abran la app 1 minuto hoy para cerrar el día arriba de 12.`);
    }
    if (scores.play.avgLast3 < TARGET_DAILY_USERS) {
      tips.push('En los últimos 3 días bajó el promedio en Play Store: un mensaje corto por WhatsApp pidiendo abrir la app y dejar comentario privado ayuda mucho.');
    }
    if (tips.length < 2) {
      tips.push('Mantén la app estable y responde bien el cuestionario de producción contando los cambios y pruebas reales.');
    }

    const payload = {
      ok: true,
      generatedAt: now,
      today,
      testStart: PLAY_TEST_START,
      testStartLabel: fmtShortDay(PLAY_TEST_START),
      targetEndDate,
      targetEndLabel: fmtShortDay(targetEndDate),
      earliestRecordedDay: earliestDay,
      earliestRecordedLabel: fmtShortDay(earliestDay),
      targetDays: TARGET_DAYS,
      targetDailyUsers: TARGET_DAILY_USERS,
      completedDaysInWindow,
      daysLeft,
      onlineNow: {
        total: new Set([...onlineAllP, ...onlineAllD]).size,
        passengers: onlineAllP.size,
        drivers: onlineAllD.size,
        playStore: onlinePlay.size,
      },
      totals: {
        all: { total: uniqueAllTotal, passengers: uniqueAllP.size, drivers: uniqueAllD.size },
        play: { total: uniquePlayTotal, passengers: uniquePlayP.size, drivers: uniquePlayD.size },
        v19: { total: uniqueV19Total, passengers: uniqueV19P.size, drivers: uniqueV19D.size },
        playPool: { total: playUsersTotal, passengers: playUsersPassengers, drivers: playUsersDrivers },
        v19Pool: { total: v19UsersTotal, passengers: v19UsersPassengers, drivers: v19UsersDrivers },
        testersRegisteredOnWeb: testersSnap.size,
        orders: {
          rides: ridesSnap.size,
          deliveries: delSnap.size,
          errands: errSnap.size,
          total: totalOrders,
        },
      },
      scores,
      daily,
      tips,
      note: 'El historial diario sale de `presence_hours` (marca 1 vez por hora cuando alguien abre la app). El filtro "Play Store (1.0.15+)" y "v1.0.19" cruza cada usuario con su última versión registrada en `presence`. El porcentaje es una estimación orientativa, no oficial de Google Play.',
    };

    memoryCache = { at: now, data: payload };
    return NextResponse.json({ ...payload, cached: false });
  } catch (err) {
    console.error('[play-readiness]', err);
    return NextResponse.json({ ok: false, error: 'No se pudo generar el informe.' }, { status: 500 });
  }
}
