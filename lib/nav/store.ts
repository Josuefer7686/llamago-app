'use client';

import { create } from 'zustand';

export type NavTarget = {
  lat: number;
  lng: number;
  name: string;
  /** para el texto de arriba: a qué vas */
  kind?: 'pickup' | 'destination' | 'hunt' | 'restaurant' | 'customer' | 'place';
};

type NavState = {
  target: NavTarget | null;
  start: (t: NavTarget) => void;
  stop: () => void;
};

/** GPS propio: cualquier pantalla llama a startNav(...) y se abre la navegación paso a paso. */
export const useNav = create<NavState>((set) => ({
  target: null,
  start: (t) => set({ target: t }),
  stop: () => set({ target: null }),
}));

export const startNav = (t: NavTarget) => useNav.getState().start(t);
export const stopNav = () => useNav.getState().stop();
