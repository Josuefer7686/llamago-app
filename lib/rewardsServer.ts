import 'server-only';
import crypto from 'node:crypto';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { sendPush } from '@/lib/push';
import { notifyAdmin } from '@/lib/safety';
import {
  REWARDS_DOC, boliviaDay, levelFor, mergeConfig, periodKeyFor, referralOpen,
  type DriverRewards, type MissionType, type ReferralDoc, type RewardHistoryItem, type RewardMission, type RewardsConfig,
} from '@/lib/rewards';

/**
 * Recompensas de conductores: TODO premio (viajes gratis, puntos, niveles) lo da el servidor.
 * El cliente no puede subir `freeTripsRemaining` (firestore.rules), así que esta es la única vía.
 * Cada viaje/entrega se cuenta una sola vez gracias a `reward_events/{tipo}_{id}`.
 */

type Res = { ok: true; [k: string]: unknown } | { ok: false; error: string; code?: string };
const fail = (error: string, code?: string): Res => ({ ok: false, error, code });

const rewardsRef = (db: Firestore, uid: string) => db.collection('driver_rewards').doc(uid);

// ───────── Configuración y misiones (caché corta) ─────────
let cfgCache: { at: number; v: RewardsConfig } | null = null;
let misCache: { at: number; v: RewardMission[] } | null = null;

export async function readRewardsConfig(db: Firestore, fresh = false): Promise<RewardsConfig> {
  if (!fresh && cfgCache && Date.now() - cfgCache.at < 30_000) return cfgCache.v;
  const v = mergeConfig((await db.doc(REWARDS_DOC).get()).data());
  cfgCache = { at: Date.now(), v };
  return v;
}

export function normalizeMission(id: string, d: any): RewardMission {
  const n = (v: unknown, def: number, min: number, max: number) => {
    const x = Math.round(Number(v));
    return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : def;
  };
  const type: MissionType = d?.type === 'DELIVERIES' || d?.type === 'REFERRALS' ? d.type : 'RIDES';
  return {
    id,
    title: String(d?.title || 'Misión').slice(0, 80),
    description: String(d?.description || '').slice(0, 160),
    type,
    target: n(d?.target, 10, 1, 10000),
    period: d?.period === 'ONCE' ? 'ONCE' : 'WEEKLY',
    rewardFreeTrips: n(d?.rewardFreeTrips, 0, 0, 50),
    rewardPoints: n(d?.rewardPoints, 0, 0, 10000),
    active: d?.active !== false,
    order: n(d?.order, 99, 0, 9999),
  };
}

export async function readMissions(db: Firestore, fresh = false): Promise<RewardMission[]> {
  if (!fresh && misCache && Date.now() - misCache.at < 30_000) return misCache.v;
  const snap = await db.collection('reward_missions').get();
  const v = snap.docs.map((d) => normalizeMission(d.id, d.data())).sort((a, b) => a.order - b.order);
  misCache = { at: Date.now(), v };
  return v;
}

export function clearRewardsCache() { cfgCache = null; misCache = null; }

// ───────── Estado del conductor ─────────
export function normalizeRewards(raw: any, uid: string): DriverRewards {
  return {
    uid,
    name: raw?.name || '',
    points: Math.max(0, Number(raw?.points || 0)),
    level: String(raw?.level || ''),
    code: String(raw?.code || ''),
    missions: raw?.missions && typeof raw.missions === 'object' ? { ...raw.missions } : {},
    referrals: {
      registered: Number(raw?.referrals?.registered || 0),
      completed: Number(raw?.referrals?.completed || 0),
      freeTripsEarned: Number(raw?.referrals?.freeTripsEarned || 0),
    },
    referralsDay: raw?.referralsDay && typeof raw.referralsDay === 'object' ? raw.referralsDay : { day: '', count: 0 },
    totalRides: Number(raw?.totalRides || 0),
    totalDeliveries: Number(raw?.totalDeliveries || 0),
    history: Array.isArray(raw?.history) ? raw.history.slice(0, 30) : [],
    updatedAtMs: Number(raw?.updatedAtMs || 0),
  };
}

const addHistory = (s: DriverRewards, item: Omit<RewardHistoryItem, 'atMs'>, now: number) => {
  s.history = [{ ...item, atMs: now }, ...s.history].slice(0, 30);
};

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function makeCode(name: string) {
  const letters = (name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z]/g, '');
  const head = (letters.length >= 3 ? letters : 'LLAMA').slice(0, 4);
  const bytes = crypto.randomBytes(3);
  return head + Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

/** Crea el casillero de recompensas y el link propio del conductor si aún no existen. */
export async function ensureDriverRewards(db: Firestore, uid: string): Promise<DriverRewards | null> {
  const ref = rewardsRef(db, uid);
  const existing = (await ref.get()).data();
  if (existing?.code) return normalizeRewards(existing, uid);
  const user = (await db.collection('users').doc(uid).get()).data();
  if (user?.role !== 'DRIVER') return null;
  const cfg = await readRewardsConfig(db);
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = makeCode(user?.name || '');
    const codeRef = db.collection('referral_codes').doc(code);
    try {
      const out = await db.runTransaction(async (tx) => {
        const [cur, taken] = await Promise.all([tx.get(ref), tx.get(codeRef)]);
        if (cur.data()?.code) return normalizeRewards(cur.data(), uid);
        if (taken.exists) return null;
        const s = normalizeRewards(cur.data(), uid);
        s.code = code;
        s.name = String(user?.name || '').slice(0, 60);
        s.level = levelFor(s.points, cfg.levels).current.id;
        s.updatedAtMs = Date.now();
        tx.set(codeRef, { driverId: uid, createdAtMs: Date.now() });
        tx.set(ref, s);
        return s;
      });
      if (out) return out;
    } catch (e) {
      console.warn('rewards: no se pudo crear el código', e);
    }
  }
  return null;
}

/** Suma progreso a las misiones de un tipo. Devuelve lo que se ganó al cumplir alguna. */
function applyMissions(s: DriverRewards, missions: RewardMission[], type: MissionType, inc: number, now: number) {
  let freeTrips = 0, points = 0;
  const done: string[] = [];
  for (const m of missions) {
    if (!m.active || m.type !== type) continue;
    const key = periodKeyFor(m, now);
    const cur = s.missions[m.id];
    const p = cur && cur.periodKey === key ? { ...cur } : { periodKey: key, progress: 0 };
    if (p.doneAtMs) continue;
    p.progress = Math.min(m.target, p.progress + inc);
    if (p.progress >= m.target) {
      p.doneAtMs = now;
      freeTrips += m.rewardFreeTrips;
      points += m.rewardPoints;
      done.push(m.title);
      const prize = [m.rewardFreeTrips ? `${m.rewardFreeTrips} viaje${m.rewardFreeTrips === 1 ? '' : 's'} gratis` : '', m.rewardPoints ? `${m.rewardPoints} pts` : ''].filter(Boolean).join(' + ');
      addHistory(s, { kind: m.rewardFreeTrips ? 'FREE_TRIPS' : 'POINTS', text: `Misión cumplida: ${m.title}${prize ? ` → ${prize}` : ''}` }, now);
    }
    s.missions[m.id] = p;
  }
  s.points += points;
  return { freeTrips, points, done };
}

type Job = { kind: 'RIDE' | 'DELIVERY'; jobId: string; driverId: string; customerId: string; price: number };

/**
 * Cuenta un viaje o una entrega terminada: puntos y misiones del conductor y,
 * si el cliente vino invitado por link y es su primer viaje, los viajes gratis del conductor que lo invitó.
 */
export async function trackJob(db: Firestore, job: Job): Promise<void> {
  const { kind, jobId, driverId, customerId, price } = job;
  if (!jobId || !driverId || driverId === customerId) return;
  const [cfg, missions] = await Promise.all([readRewardsConfig(db), readMissions(db)]);
  const now = Date.now();
  const evRef = db.collection('reward_events').doc(`${kind}_${jobId}`);
  const refRef = customerId ? db.collection('referrals').doc(customerId) : null;

  const pushes = new Map<string, { title: string; body: string }>();
  const levelUps: { uid: string; name: string; level: string; levelName: string; prize: string }[] = [];

  await db.runTransaction(async (tx) => {
    pushes.clear(); levelUps.length = 0;
    const ev = await tx.get(evRef);
    if (ev.exists) return;
    const [dSnap, refSnap] = await Promise.all([tx.get(rewardsRef(db, driverId)), refRef ? tx.get(refRef) : Promise.resolve(null)]);
    const referral = refSnap?.data() as ReferralDoc | undefined;
    const refOk = !!referral && referral.status === 'REGISTERED' && referralOpen(cfg, now) && price >= cfg.referral.minTripBs && referral.driverId !== customerId;
    const otherSnap = refOk && referral!.driverId !== driverId ? await tx.get(rewardsRef(db, referral!.driverId)) : null;

    // ── lecturas listas; a partir de aquí solo escrituras ──
    const states = new Map<string, DriverRewards>();
    const before = new Map<string, number>();
    const d = normalizeRewards(dSnap.data(), driverId);
    states.set(driverId, d); before.set(driverId, d.points);
    const free = new Map<string, number>();
    const addFree = (uid: string, n: number) => n > 0 && free.set(uid, (free.get(uid) || 0) + n);

    const pts = kind === 'RIDE' ? cfg.pointsPerRide : cfg.pointsPerDelivery;
    d.points += pts;
    if (kind === 'RIDE') d.totalRides = (d.totalRides || 0) + 1; else d.totalDeliveries = (d.totalDeliveries || 0) + 1;
    const m1 = applyMissions(d, missions, kind === 'RIDE' ? 'RIDES' : 'DELIVERIES', 1, now);
    addFree(driverId, m1.freeTrips);
    if (m1.done.length) pushes.set(driverId, { title: '🏆 ¡Misión cumplida!', body: `${m1.done[0]}${m1.freeTrips ? ` · +${m1.freeTrips} viajes gratis` : ''}` });

    if (refOk && referral) {
      const rid = referral.driverId;
      let r = states.get(rid);
      if (!r) { r = normalizeRewards(otherSnap?.data(), rid); states.set(rid, r); before.set(rid, r.points); }
      const n = cfg.referral.freeTrips;
      r.referrals.completed += 1;
      r.referrals.freeTripsEarned += n;
      r.points += cfg.referral.points;
      addFree(rid, n);
      addHistory(r, { kind: 'REFERRAL', text: `${referral.passengerName || 'Tu invitado'} hizo su primer viaje → +${n} viajes gratis${cfg.referral.points ? ` y +${cfg.referral.points} pts` : ''}` }, now);
      const m2 = applyMissions(r, missions, 'REFERRALS', 1, now);
      addFree(rid, m2.freeTrips);
      pushes.set(rid, { title: `🎉 +${n + m2.freeTrips} viajes gratis`, body: `${referral.passengerName || 'Tu invitado'} hizo su primer viaje en LlamaGO. ¡Sigue invitando!` });
      tx.update(refRef!, { status: 'COMPLETED', completedAtMs: now, jobId: `${kind}_${jobId}`, freeTripsGiven: n, pointsGiven: cfg.referral.points });
    }

    for (const [uid, s] of states) {
      const prev = levelFor(before.get(uid) || 0, cfg.levels);
      const lv = levelFor(s.points, cfg.levels);
      s.level = lv.current.id;
      if (lv.index > prev.index) {
        addHistory(s, { kind: 'LEVEL', text: `¡Subiste a nivel ${lv.current.name}!${lv.current.prize ? ` Premio: ${lv.current.prize}` : ''}` }, now);
        levelUps.push({ uid, name: s.name || '', level: lv.current.id, levelName: lv.current.name, prize: lv.current.prize });
        pushes.set(uid, { title: `⭐ ¡Nivel ${lv.current.name}!`, body: lv.current.prize ? `Ganaste: ${lv.current.prize}. Te contactaremos para entregártelo.` : 'Sigue sumando puntos.' });
      }
      s.updatedAtMs = now;
      tx.set(rewardsRef(db, uid), s);
    }
    for (const [uid, n] of free) tx.set(db.collection('users').doc(uid), { freeTripsRemaining: FieldValue.increment(n) }, { merge: true });
    tx.set(evRef, { kind, jobId, driverId, customerId, price, atMs: now, referral: refOk ? referral!.driverId : null });
  });

  for (const l of levelUps) {
    if (l.prize) {
      await db.collection('reward_prizes').doc(`${l.uid}_${l.level}`).create({ uid: l.uid, name: l.name, level: l.level, levelName: l.levelName, prize: l.prize, status: 'PENDING', createdAtMs: Date.now() }).catch(() => {});
      await notifyAdmin(`🏆 Recompensas: ${l.name || l.uid} subió a nivel ${l.levelName}. Premio por entregar: ${l.prize}. (Panel → Recompensas)`);
    }
  }
  await Promise.allSettled([...pushes].map(([uid, p]) => sendPush([uid], { ...p, tag: `rewards-${uid}` })));
}

/** Viaje urbano terminado (lo llama /api/push/event con el viaje leído del servidor). */
export async function trackRideDoc(db: Firestore, rideId: string, ride: any) {
  if (ride?.status !== 'COMPLETED' || !ride?.driverId || !ride?.passengerId) return;
  const price = Number(ride.price || 0);
  if (!(price > 0)) return;
  try {
    await trackJob(db, { kind: 'RIDE', jobId: rideId, driverId: String(ride.driverId), customerId: String(ride.passengerId), price });
  } catch (e) {
    console.warn('rewards: no se pudo contar el viaje', e);
  }
}

// ───────── Invitación por link ─────────
export const cleanCode = (v: unknown) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);

/** ¿El pasajero ya terminó algún viaje o pedido? (entonces ya no cuenta como nuevo) */
async function hasPastTrips(db: Firestore, uid: string) {
  const [rides, orders] = await Promise.all([
    db.collection('rides').where('passengerId', '==', uid).limit(40).get(),
    db.collection('delivery_orders').where('customerId', '==', uid).limit(40).get(),
  ]);
  return rides.docs.some((d) => d.data().status === 'COMPLETED') || orders.docs.some((d) => d.data().status === 'DELIVERED');
}

/** El pasajero entró por el link de un conductor: queda registrado como su invitado. */
export async function claimReferral(db: Firestore, uid: string, rawCode: string): Promise<Res> {
  const code = cleanCode(rawCode);
  if (code.length < 4) return fail('Link no válido.', 'bad_code');
  const cfg = await readRewardsConfig(db);
  if (!referralOpen(cfg)) return fail('La promoción terminó.', 'closed');
  const user = (await db.collection('users').doc(uid).get()).data();
  if (!user || user.role === 'DRIVER') return fail('Solo para cuentas de pasajero.', 'not_passenger');
  if (await hasPastTrips(db, uid)) return fail('Ya hiciste viajes antes.', 'not_new');

  const refRef = db.collection('referrals').doc(uid);
  const codeRef = db.collection('referral_codes').doc(code);
  const now = Date.now();
  const today = boliviaDay(now);
  let driverId = '';
  try {
    await db.runTransaction(async (tx) => {
      const [existing, codeSnap] = await Promise.all([tx.get(refRef), tx.get(codeRef)]);
      if (existing.exists) throw Object.assign(new Error('Ya estabas registrado como invitado.'), { code: 'already' });
      driverId = String(codeSnap.data()?.driverId || '');
      if (!driverId) throw Object.assign(new Error('Link no válido.'), { code: 'bad_code' });
      if (driverId === uid) throw Object.assign(new Error('No puedes invitarte a ti mismo.'), { code: 'self' });
      const dSnap = await tx.get(rewardsRef(db, driverId));
      const s = normalizeRewards(dSnap.data(), driverId);
      const day = s.referralsDay?.day === today ? s.referralsDay.count : 0;
      if (day >= cfg.referral.maxPerDay) throw Object.assign(new Error('Este conductor llegó al tope de invitados de hoy.'), { code: 'cap' });
      s.referrals.registered += 1;
      s.referralsDay = { day: today, count: day + 1 };
      const name = String(user.name || 'Un pasajero').split(' ').slice(0, 2).join(' ').slice(0, 40);
      addHistory(s, { kind: 'INFO', text: `${name} se registró con tu link. Cuando haga su primer viaje ganas ${cfg.referral.freeTrips} viajes gratis.` }, now);
      s.updatedAtMs = now;
      tx.set(rewardsRef(db, driverId), s);
      tx.set(refRef, {
        passengerId: uid, passengerName: name, driverId, driverName: s.name || '', code,
        status: 'REGISTERED', createdAtMs: now,
      } satisfies ReferralDoc);
    });
  } catch (e: any) {
    return fail(e?.message || 'No se pudo registrar la invitación.', e?.code);
  }
  await sendPush([driverId], { title: '🙌 Nuevo invitado', body: `Alguien se registró con tu link. Cuando haga su primer viaje ganas ${cfg.referral.freeTrips} viajes gratis.`, tag: `rewards-${driverId}` }).catch(() => 0);
  return { ok: true };
}

// ───────── Acciones del panel ─────────
export async function adminRevokeReferral(db: Firestore, passengerId: string): Promise<Res> {
  const refRef = db.collection('referrals').doc(passengerId);
  const cfg = await readRewardsConfig(db);
  try {
    await db.runTransaction(async (tx) => {
      const r = (await tx.get(refRef)).data() as ReferralDoc | undefined;
      if (!r) throw new Error('No existe.');
      if (r.status === 'REVOKED') return;
      const dRef = rewardsRef(db, r.driverId);
      const uRef = db.collection('users').doc(r.driverId);
      const [dSnap, uSnap] = await Promise.all([tx.get(dRef), tx.get(uRef)]);
      const s = normalizeRewards(dSnap.data(), r.driverId);
      const now = Date.now();
      if (r.status === 'COMPLETED') {
        const n = Number(r.freeTripsGiven || 0), p = Number(r.pointsGiven || 0);
        s.referrals.completed = Math.max(0, s.referrals.completed - 1);
        s.referrals.freeTripsEarned = Math.max(0, s.referrals.freeTripsEarned - n);
        s.points = Math.max(0, s.points - p);
        const cur = Number(uSnap.data()?.freeTripsRemaining || 0);
        if (n) tx.set(uRef, { freeTripsRemaining: Math.max(0, cur - n) }, { merge: true });
        addHistory(s, { kind: 'INFO', text: `Se anuló la invitación de ${r.passengerName || 'un pasajero'} (−${n} viajes gratis).` }, now);
      } else {
        s.referrals.registered = Math.max(0, s.referrals.registered - 1);
      }
      s.level = levelFor(s.points, cfg.levels).current.id;
      s.updatedAtMs = now;
      tx.set(dRef, s);
      tx.update(refRef, { status: 'REVOKED', revokedAtMs: now });
    });
  } catch (e: any) {
    return fail(e?.message || 'No se pudo anular.');
  }
  return { ok: true };
}

export async function adminAdjustPoints(db: Firestore, uid: string, delta: number, reason: string): Promise<Res> {
  if (!Number.isFinite(delta) || !delta || Math.abs(delta) > 100000) return fail('Cantidad no válida.');
  const cfg = await readRewardsConfig(db);
  const ref = rewardsRef(db, uid);
  let levelUp: { name: string; levelName: string; level: string; prize: string } | null = null;
  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new Error('Este conductor aún no tiene recompensas.');
      const s = normalizeRewards(snap.data(), uid);
      const prev = levelFor(s.points, cfg.levels);
      s.points = Math.max(0, Math.round(s.points + delta));
      const lv = levelFor(s.points, cfg.levels);
      s.level = lv.current.id;
      addHistory(s, { kind: 'POINTS', text: `${delta > 0 ? '+' : ''}${Math.round(delta)} pts del equipo LlamaGO${reason ? `: ${reason.slice(0, 60)}` : ''}` }, Date.now());
      if (lv.index > prev.index) {
        addHistory(s, { kind: 'LEVEL', text: `¡Subiste a nivel ${lv.current.name}!${lv.current.prize ? ` Premio: ${lv.current.prize}` : ''}` }, Date.now());
        levelUp = { name: s.name || '', level: lv.current.id, levelName: lv.current.name, prize: lv.current.prize };
      }
      s.updatedAtMs = Date.now();
      tx.set(ref, s);
    });
  } catch (e: any) {
    return fail(e?.message || 'No se pudo guardar.');
  }
  const up = levelUp as { name: string; levelName: string; level: string; prize: string } | null;
  if (up?.prize) {
    await db.collection('reward_prizes').doc(`${uid}_${up.level}`).create({ uid, name: up.name, level: up.level, levelName: up.levelName, prize: up.prize, status: 'PENDING', createdAtMs: Date.now() }).catch(() => {});
  }
  await sendPush([uid], { title: delta > 0 ? `⭐ +${Math.round(delta)} puntos` : 'Puntos ajustados', body: reason || 'Revisa tu Centro de Recompensas.', tag: `rewards-${uid}` }).catch(() => 0);
  return { ok: true };
}
