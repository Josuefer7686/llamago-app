'use client';

import { useEffect, useState } from 'react';
import { mergeFares, setFares, setFareRegion, getFares, type FaresConfig } from '@/lib/fares';
import { useRegion } from '@/hooks/useRegion';

const REFRESH_MS = 3 * 60 * 1000;

/**
 * Trae las tarifas que el dueño dejó en /admin PARA LA CIUDAD donde está el teléfono y las pone a valer.
 * Se renueva solo. Si no hay internet, siguen las últimas conocidas (o las de fábrica de esa ciudad).
 * El precio de un viaje ya pedido NO cambia: queda guardado en el viaje.
 */
export function useFares(): FaresConfig {
  const region = useRegion().id;
  setFareRegion(region); // idempotente: que el resto de la app calcule con la ciudad correcta desde el primer render
  const [cfg, setCfg] = useState<FaresConfig>(getFares());
  useEffect(() => {
    let dead = false;
    const load = async () => {
      try {
        const j = await fetch(`/api/fares?region=${region}`, { cache: 'no-store' }).then((r) => r.json());
        const next = mergeFares(j, region);
        setFares(next, region);
        if (!dead) setCfg(next);
      } catch { /* sin internet: se quedan las tarifas conocidas */ }
    };
    void load();
    const t = setInterval(load, REFRESH_MS);
    return () => { dead = true; clearInterval(t); };
  }, [region]);
  return cfg;
}
