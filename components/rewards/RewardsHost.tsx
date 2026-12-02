'use client';

import { useEffect, useRef, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAppStore } from '@/store/useAppStore';
import { rewardsClient } from '@/services/rewardsClient';
import { IosDynamicIslandNotification, type DynamicIslandBannerData } from '@/components/shared/IosDynamicIslandNotification';
import { openRewards, refreshRewards, useRewards } from './rewardsStore';

/** Viajes gratis reales (los que dio el servidor) → al estado local, para que la app no cobre comisión de más. */
async function syncFreeTrips(uid: string) {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    const n = Number(snap.data()?.freeTripsRemaining);
    if (Number.isFinite(n)) {
      useAppStore.getState().updateUserProfile({ freeTripsRemaining: n });
      const d = useRewards.getState().data;
      if (d) useRewards.getState().setData({ ...d, freeTripsRemaining: n });
    }
  } catch { /* sin conexión: se corrige al volver */ }
}

/** Solo conductores: escucha sus recompensas en vivo y avisa arriba cuando gana algo. */
export function RewardsHost() {
  const uid = useAppStore((s) => s.user?.id);
  const setLive = useRewards((s) => s.setLive);
  const setUnseen = useRewards((s) => s.setUnseen);
  const [banner, setBanner] = useState<DynamicIslandBannerData | null>(null);
  const seen = useRef<number>(0);

  useEffect(() => {
    if (!uid) return;
    void refreshRewards();
    seen.current = Date.now();
    const unsub = rewardsClient.subscribe(uid, (s) => {
      if (!s) return;
      setLive(s);
      const fresh = (s.history || []).filter((h) => h.atMs > seen.current);
      if (!fresh.length) return;
      seen.current = Math.max(...fresh.map((h) => h.atMs));
      const top = fresh.find((h) => h.kind !== 'INFO') || fresh[0];
      setBanner({
        id: `rw-${top.atMs}`,
        type: 'SYSTEM_INFO',
        title: top.kind === 'LEVEL' ? '¡Subiste de nivel!' : top.kind === 'INFO' ? 'Recompensas' : '¡Ganaste un premio!',
        subtitle: top.text,
      });
      if (useAppStore.getState().activeTab !== 'REWARDS') setUnseen(true);
      void syncFreeTrips(uid);
    });
    return () => unsub();
  }, [uid, setLive, setUnseen]);

  return (
    <>
      <IosDynamicIslandNotification banner={banner} onClose={() => setBanner(null)} onAction={() => { setBanner(null); openRewards(); }} />
    </>
  );
}
