'use client';

import { doc, onSnapshot, type Unsubscribe } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { REF_STORAGE_KEY, type DriverRewards, type RewardLevel, type RewardMission, type RewardsConfig } from '@/lib/rewards';

export interface RewardsData {
  state: DriverRewards;
  missions: RewardMission[];
  levels: RewardLevel[];
  referral: RewardsConfig['referral'] & { open: boolean };
  pointsPerRide: number;
  pointsPerDelivery: number;
  link: string;
  freeTripsRemaining: number;
}

async function authed(path: string, init?: RequestInit) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Vuelve a iniciar sesión.');
  const res = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init?.headers || {}) } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) throw Object.assign(new Error(json.error || 'No se pudo cargar.'), { code: json.code });
  return json;
}

export const rewardsClient = {
  fetchMine: (): Promise<RewardsData> => authed('/api/rewards/me', { cache: 'no-store' }),

  /** Casillero de recompensas en vivo (solo lo puede leer su dueño). */
  subscribe(uid: string, cb: (s: DriverRewards | null) => void): Unsubscribe {
    return onSnapshot(doc(db, 'driver_rewards', uid), (s) => cb(s.exists() ? ({ uid, ...s.data() } as DriverRewards) : null), () => {});
  },
};

// ───────── Link de invitación (lado del pasajero) ─────────
/** Si la app se abrió con ?ref=CODIGO, lo guarda y limpia la dirección. */
export function captureRefFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref');
    if (!ref) return;
    const clean = ref.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    if (clean.length >= 4) localStorage.setItem(REF_STORAGE_KEY, JSON.stringify({ code: clean, at: Date.now() }));
    params.delete('ref');
    const rest = params.toString();
    window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : ''));
  } catch { /* sin almacenamiento: no pasa nada */ }
}

export function pendingRef(): string | null {
  try {
    const raw = localStorage.getItem(REF_STORAGE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    // el link vale 30 días desde que se abrió
    if (!v?.code || Date.now() - Number(v.at || 0) > 30 * 86400_000) { localStorage.removeItem(REF_STORAGE_KEY); return null; }
    return String(v.code);
  } catch { return null; }
}

/** El pasajero queda como invitado del conductor dueño del link. Nunca bloquea nada. */
export async function claimPendingRef(): Promise<boolean> {
  const code = pendingRef();
  if (!code) return false;
  try {
    await authed('/api/rewards/referral', { method: 'POST', body: JSON.stringify({ ref: code }) });
    localStorage.removeItem(REF_STORAGE_KEY);
    return true;
  } catch (e: any) {
    // errores definitivos: se olvida el link; sin conexión: se reintenta la próxima vez
    if (e?.code) { try { localStorage.removeItem(REF_STORAGE_KEY); } catch { /* ok */ } }
    return false;
  }
}
