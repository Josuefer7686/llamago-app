'use client';

import { create } from 'zustand';
import type { DriverRewards } from '@/lib/rewards';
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
  try {
    const data = await rewardsClient.fetchMine();
    st.setData(data);
    useAppStore.getState().updateUserProfile({ freeTripsRemaining: data.freeTripsRemaining });
  } catch (e: any) {
    if (!st.data) st.setError(e?.message || 'No se pudo cargar. Revisa tu conexión.');
  }
}

