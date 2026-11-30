'use client';

import { useEffect, useState } from 'react';
import { RAIN_URL, boliviaHour, isNightHour, rainFromWeather, type SurgeInfo } from '@/lib/surge';

const REFRESH_MS = 2 * 60 * 1000;

/**
 * ¿Es de noche? ¿Está lloviendo en Riberalta? Se renueva solo.
 * Si el admin forzó la lluvia ("llueve" / "no llueve") manda eso; si no, el clima.
 * Si todo falla, se asume que no llueve.
 */
export function useSurge(): SurgeInfo {
  const [night, setNight] = useState(false);
  const [raining, setRaining] = useState(false);

  useEffect(() => {
    const tick = () => setNight(isNightHour(boliviaHour()));
    tick();
    const t = setInterval(tick, 60_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    let dead = false;
    const check = async () => {
      try {
        const o = await fetch('/api/weather', { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
        if (o?.mode === 'rain' || o?.mode === 'dry') { if (!dead) setRaining(o.mode === 'rain'); return; }
        const j = await fetch(RAIN_URL, { cache: 'no-store' }).then((r) => r.json());
        if (!dead) setRaining(rainFromWeather(j?.current));
      } catch { /* sin internet o sin clima: sin recargo por lluvia */ }
    };
    void check();
    const t = setInterval(check, REFRESH_MS);
    return () => { dead = true; clearInterval(t); };
  }, []);

  return { raining, night };
}
