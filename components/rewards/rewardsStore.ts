'use client';

import { create } from 'zustand';
import { DEFAULT_REWARDS_CONFIG, type DriverRewards } from '@/lib/rewards';
import { rewardsClient, type RewardsData } from '@/services/rewardsClient';
import { useAppStore } from '@/store/useAppStore';

type S = {
  data: RewardsData | null;
  error: string;
  /** hay un premio nuevo que aún no vio (puntito en la pestaña Premios) */
  unseen: boolean;
  setUnseen: (v: boolean) => void;
  setData: (d: RewardsData | null) => void;
  setLive: (s: DriverRewards) => void;
  setError: (e: string) => void;
};

/** Centro de recompensas del conductor: pestaña «Premios» de la barra inferior (también desde Ingresos y el globito de viajes gratis). */
export const useRewards = create<S>((set) => ({
  data: null,
  error: '',
  unseen: false,
  setUnseen: (unseen) => set({ unseen }),
  setData: (data) => set({ data, error: '' }),
  setLive: (s) => set((st) => (st.data ? { data: { ...st.data, state: { ...st.data.state, ...s } } } : st)),
  setError: (error) => set({ error }),
}));

export const openRewards = () => useAppStore.getState().setActiveTab('REWARDS');

/** Pide al servidor el estado completo (misiones, niveles, link) y sincroniza los viajes gratis. */
export async function refreshRewards() {
  const st = useRewards.getState();
  const uid = useAppStore.getState().user?.id;
  if (process.env.NODE_ENV === 'development' && uid === 'dev-tester-driver') {
    st.setData({
      state: {
        uid,
        name: 'Conductor Tester',
        points: 145,
        level: 'BRONCE',
        code: 'TEST2027',
        missions: {
          'm-week-rides': { periodKey: '2026-W53', progress: 6 },
        },
        referrals: { registered: 3, completed: 2, freeTripsEarned: 4 },
        totalRides: 12,
        totalDeliveries: 4,
        history: [
          { text: 'Bono de prueba Tester (+30 pts)', atMs: Date.now() - 3600_000, kind: 'POINTS' },
        ],
        updatedAtMs: Date.now(),
      },
      missions: [
        {
          id: 'm-week-rides',
          title: 'Completa 10 viajes esta semana',
          description: 'Conéctate en horas pico para llegar más rápido.',
          type: 'RIDES',
          target: 10,
          period: 'WEEKLY',
          rewardFreeTrips: 2,
          rewardPoints: 30,
          active: true,
          order: 1,
        },
      ],
      levels: DEFAULT_REWARDS_CONFIG.levels,
      referral: { ...DEFAULT_REWARDS_CONFIG.referral, open: true },
      pointsPerRide: DEFAULT_REWARDS_CONFIG.pointsPerRide,
      pointsPerDelivery: DEFAULT_REWARDS_CONFIG.pointsPerDelivery,
      link: 'https://llamago-bo.web.app/?ref=TEST2027',
      freeTripsRemaining: 0,
    });
    return;
  }
  try {
    const data = await rewardsClient.fetchMine();
    st.setData(data);
    useAppStore.getState().updateUserProfile({ freeTripsRemaining: data.freeTripsRemaining });
  } catch (e: any) {
    if (!st.data) st.setError(e?.message || 'No se pudo cargar. Revisa tu conexión.');
  }
}

