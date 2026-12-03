'use client';

import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db, isFirebaseConfigured } from '@/lib/firebase';

/**
 * Multa pendiente del pasajero por haber cancelado tarde (Bs). La pone y la quita solo el servidor
 * (lib/cancelFine.ts); aquí solo se lee. Se vuelve a leer cuando cambia `refreshKey` (por ejemplo al terminar un viaje).
 */
export function useCancelDebt(uid: string | undefined, refreshKey: string | number | undefined): number {
  const [amount, setAmount] = useState(0);
  useEffect(() => {
    if (!uid || !isFirebaseConfigured()) return;
    let dead = false;
    const read = () => getDoc(doc(db, 'users', uid))
      .then((s) => { if (!dead) setAmount(Math.max(0, Number(s.data()?.cancelDebt?.amount) || 0)); })
      .catch(() => { /* sin internet: se queda lo último */ });
    void read();
    // el servidor anota la multa unos segundos después de cancelar: se vuelve a mirar
    const t = setTimeout(read, 6000);
    return () => { dead = true; clearTimeout(t); };
  }, [uid, refreshKey]);
  return amount;
}
