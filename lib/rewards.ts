/**
 * LlamaGO Recompensas (solo conductores). Tipos y reglas compartidas entre el servidor y la app.
 * Todo lo que da premios (viajes gratis, puntos) lo decide el SERVIDOR (lib/rewardsServer.ts).
 */

export type MissionType = 'RIDES' | 'DELIVERIES' | 'REFERRALS';
export type MissionPeriod = 'WEEKLY' | 'ONCE';

export interface RewardMission {
  id: string;
  title: string;
  description?: string;
  type: MissionType;
  target: number;
  period: MissionPeriod;
  rewardFreeTrips: number;
  rewardPoints: number;
  active: boolean;
  order: number;
}

export interface RewardLevel { id: string; name: string; min: number; prize: string }

export interface RewardsConfig {
  referral: {
    active: boolean;
    /** fin de la campaña (ms) o null = sin fecha */
    endsAtMs: number | null;
    freeTrips: number;
    points: number;
    /** precio mínimo del primer viaje del invitado para que cuente */
    minTripBs: number;
    /** invitados nuevos por conductor por día */
    maxPerDay: number;
  };
  pointsPerRide: number;
  pointsPerDelivery: number;
  levels: RewardLevel[];
}

export const REWARDS_DOC = 'system_config/rewards';

export const DEFAULT_REWARDS_CONFIG: RewardsConfig = {
  referral: { active: true, endsAtMs: null, freeTrips: 2, points: 20, minTripBs: 5, maxPerDay: 10 },
  pointsPerRide: 5,
  pointsPerDelivery: 5,
  levels: [
    { id: 'BRONCE', name: 'Bronce', min: 0, prize: '' },
    { id: 'PLATA', name: 'Plata', min: 1500, prize: 'Vale de gasolina Bs 20' },
    { id: 'ORO', name: 'Oro', min: 4000, prize: 'Aceite para tu moto (1 litro)' },
    { id: 'PLATINO', name: 'Platino', min: 7500, prize: 'Chaleco oficial LlamaGO' },
    { id: 'DIAMANTE', name: 'Diamante', min: 12000, prize: 'Mochila térmica de delivery LlamaGO' },
  ],
};

export const SAMPLE_MISSIONS: Omit<RewardMission, 'id'>[] = [
  { title: 'Invita 3 pasajeros nuevos', description: 'Que se registren con tu link y hagan su primer viaje.', type: 'REFERRALS', target: 3, period: 'WEEKLY', rewardFreeTrips: 1, rewardPoints: 15, active: true, order: 1 },
  { title: 'Completa 20 viajes esta semana', description: 'Viajes terminados en LlamaGO.', type: 'RIDES', target: 20, period: 'WEEKLY', rewardFreeTrips: 2, rewardPoints: 10, active: true, order: 2 },
  { title: 'Completa 5 entregas de delivery', description: 'Pedidos entregados al cliente.', type: 'DELIVERIES', target: 5, period: 'WEEKLY', rewardFreeTrips: 0, rewardPoints: 10, active: true, order: 3 },
  { title: 'Tus primeros 10 viajes', description: 'Una sola vez, para empezar con todo.', type: 'RIDES', target: 10, period: 'ONCE', rewardFreeTrips: 2, rewardPoints: 10, active: true, order: 4 },
];

export interface MissionProgress { periodKey: string; progress: number; doneAtMs?: number }
export interface RewardHistoryItem { text: string; atMs: number; kind: 'POINTS' | 'FREE_TRIPS' | 'LEVEL' | 'REFERRAL' | 'INFO' }

export interface DriverRewards {
  uid: string;
  name?: string;
  points: number;
  level: string;
  code: string;
  missions: Record<string, MissionProgress>;
  referrals: { registered: number; completed: number; freeTripsEarned: number };
  referralsDay?: { day: string; count: number };
  totalRides?: number;
  totalDeliveries?: number;
  history: RewardHistoryItem[];
  updatedAtMs?: number;
}

export interface ReferralDoc {
  passengerId: string;
  passengerName: string;
  driverId: string;
  driverName: string;
  code: string;
  status: 'REGISTERED' | 'COMPLETED' | 'REVOKED';
  createdAtMs: number;
  completedAtMs?: number;
  jobId?: string;
  freeTripsGiven?: number;
  pointsGiven?: number;
}

export const MISSION_TYPE_LABEL: Record<MissionType, string> = {
  RIDES: 'Viajes completados',
  DELIVERIES: 'Entregas de delivery',
  REFERRALS: 'Pasajeros invitados (con su primer viaje)',
};

/** Junta lo guardado con los valores por defecto (por si falta algo). */
export function mergeConfig(raw: any): RewardsConfig {
  const d = DEFAULT_REWARDS_CONFIG;
  const r = raw?.referral || {};
  const num = (v: unknown, def: number, min = 0, max = 100000) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  const levels = Array.isArray(raw?.levels) && raw.levels.length
    ? raw.levels.map((l: any, i: number) => ({
        id: String(l?.id || d.levels[i]?.id || `N${i}`).slice(0, 20),
        name: String(l?.name || d.levels[i]?.name || `Nivel ${i + 1}`).slice(0, 30),
        min: num(l?.min, d.levels[i]?.min ?? 0),
        prize: String(l?.prize ?? '').slice(0, 80),
      }))
    : d.levels;
  return {
    referral: {
      active: typeof r.active === 'boolean' ? r.active : d.referral.active,
      endsAtMs: r.endsAtMs == null || r.endsAtMs === '' ? null : num(r.endsAtMs, 0, 0, 9e15) || null,
      freeTrips: num(r.freeTrips, d.referral.freeTrips, 0, 20),
      points: num(r.points, d.referral.points, 0, 10000),
      minTripBs: num(r.minTripBs, d.referral.minTripBs, 0, 500),
      maxPerDay: num(r.maxPerDay, d.referral.maxPerDay, 1, 500),
    },
    pointsPerRide: num(raw?.pointsPerRide, d.pointsPerRide, 0, 1000),
    pointsPerDelivery: num(raw?.pointsPerDelivery, d.pointsPerDelivery, 0, 1000),
    levels: [...levels].sort((a, b) => a.min - b.min),
  };
}

export const referralOpen = (c: RewardsConfig, now = Date.now()) =>
  c.referral.active && (!c.referral.endsAtMs || now < c.referral.endsAtMs);

/** Nivel actual y siguiente según los puntos. */
export function levelFor(points: number, levels: RewardLevel[]) {
  const sorted = [...levels].sort((a, b) => a.min - b.min);
  let idx = 0;
  sorted.forEach((l, i) => { if (points >= l.min) idx = i; });
  return { current: sorted[idx], next: sorted[idx + 1] ?? null, index: idx, levels: sorted };
}

/** Bolivia no usa horario de verano: UTC-4. */
const boliviaDate = (ms = Date.now()) => new Date(ms - 4 * 3600 * 1000);
export const boliviaDay = (ms = Date.now()) => boliviaDate(ms).toISOString().slice(0, 10);

/** Clave de la semana (fecha del lunes, hora Bolivia). Las misiones semanales se reinician solas el lunes. */
export function weekKey(ms = Date.now()) {
  const d = boliviaDate(ms);
  const dow = (d.getUTCDay() + 6) % 7; // 0 = lunes
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

export const periodKeyFor = (m: Pick<RewardMission, 'period'>, ms = Date.now()) => (m.period === 'WEEKLY' ? weekKey(ms) : 'once');

/** Progreso de una misión para el periodo actual (si es de otra semana, vuelve a 0). */
export function progressFor(m: RewardMission, p: MissionProgress | undefined, ms = Date.now()) {
  const key = periodKeyFor(m, ms);
  if (!p || p.periodKey !== key) return { progress: 0, done: false };
  return { progress: Math.min(m.target, p.progress), done: !!p.doneAtMs };
}

export const inviteLink = (code: string, origin = 'https://llamago.vercel.app') => `${origin}/?ref=${encodeURIComponent(code)}`;

export const REF_STORAGE_KEY = 'llamago_ref';
