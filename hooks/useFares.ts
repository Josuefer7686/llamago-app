'use client';

import { useEffect, useState } from 'react';
import { mergeFares, setFares, getFares, type FaresConfig } from '@/lib/fares';

const REFRESH_MS = 3 * 60 * 1000;

/**
 * Trae las tarifas que el dueño dejó en /admin y las pone a valer en este teléfono.
 * Se renueva solo. Si no hay internet, siguen las últimas conocidas (o las de por defecto).
 * El precio de un viaje ya pedido NO cambia: queda guardado en el viaje.
 */
export function useFares(): FaresConfig {
  const [cfg, setCfg] = useState<FaresConfig>(getFares());
  useEffect(() => {
    let dead = false;
    const load = async () => {
      try {
        const j = await fetch('/api/fares', { cache: 'no-store' }).then((r) => r.json());
        const next = mergeFares(j);
        setFares(next);
        if (!dead) setCfg(next);
      } catch { /* sin internet: se quedan las tarifas conocidas */ }
    };
    void load();
    const t = setInterval(load, REFRESH_MS);
    return () => { dead = true; clearInterval(t); };
  }, []);
  return cfg;
}
