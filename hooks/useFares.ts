'use client';

import { useEffect, useState } from 'react';
import { mergeFares, setFares, setFareRegion, getFares, type FaresConfig } from '@/lib/fares';
import { useRegion } from '@/hooks/useRegion';

/** Cada cuánto se pregunta por las tarifas: el cambio del panel llega al teléfono en ~15 s. */
const REFRESH_MS = 15 * 1000;

/**
 * Trae las tarifas que el dueño dejó en /admin PARA LA CIUDAD donde está el teléfono y las pone a valer.
 * Se renueva cada 15 s (y al volver a la app), así un cambio del panel se aplica casi al instante.
 * Si no hay internet, siguen las últimas conocidas (o las de fábrica de esa ciudad).
 * El precio de un viaje ya pedido NO cambia: queda guardado en el viaje.
 */
export function useFares(): FaresConfig {
  const region = useRegion().id;
  setFareRegion(region); // idempotente: que el resto de la app calcule con la ciudad correcta desde el primer render
  const [cfg, setCfg] = useState<FaresConfig>(getFares());
  useEffect(() => {
    let dead = false;
    const load = async () => {
      if (typeof document !== 'undefined' && document.hidden) return; // con la pantalla apagada no se gasta batería
      try {
        const j = await fetch(`/api/fares?region=${region}`, { cache: 'no-store' }).then((r) => r.json());
        const next = mergeFares(j, region);
        setFares(next, region);
        // solo re-pinta si de verdad cambió algo (si no, la app se re-renderizaba cada 15 s sin motivo)
        if (!dead) setCfg((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      } catch { /* sin internet: se quedan las tarifas conocidas */ }
    };
    void load();
    const t = setInterval(load, REFRESH_MS);
    // al volver a la app (desbloquear el teléfono, cambiar de pestaña) se pregunta de inmediato
    const onVisible = () => { if (!document.hidden) void load(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      dead = true;
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [region]);
  return cfg;
}
