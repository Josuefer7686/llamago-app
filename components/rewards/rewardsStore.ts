'use client';

import { create } from 'zustand';
import type { DriverRewards } from '@/lib/rewards';
import { rewardsClient, type RewardsData } from '@/services/rewardsClient';
import { useAppStore } from '@/store/useAppStore';

type S = {
  open: boolean;
  data: RewardsData | null;
  error: string;
  setOpen: (v: boolean) => void;
  setData: (d: RewardsData | null) => void;
  setLive: (s: DriverRewards) => void;
  setError: (e: string) => void;
};

/** Centro de recompensas del conductor: se abre desde Ingresos, Perfil o el globito de viajes gratis. */
export const useRewards = create<S>((set) => ({
  open: false,
  data: null,
  error: '',
  setOpen: (open) => set({ open }),
  setData: (data) => set({ data, error: '' }),
  setLive: (s) => set((st) => (st.data ? { data: { ...st.data, state: { ...st.data.state, ...s } } } : st)),
  setError: (error) => set({ error }),
}));

export const openRewards = () => useRewards.getState().setOpen(true);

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

