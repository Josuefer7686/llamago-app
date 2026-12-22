'use client';

import { useRegion } from '@/hooks/useRegion';
import { useEffect, useState } from 'react';
import { rainUrl, boliviaHour, isNightHour, rainFromWeather, type SurgeInfo } from '@/lib/surge';

const WEATHER_MODE_REFRESH_MS = 30 * 1000;
const METEO_REFRESH_MS = 3 * 60 * 1000;

/**
 * ¿Es de noche? ¿Está lloviendo en Riberalta? Se renueva solo.
 * Si el admin forzó la lluvia ("llueve" / "no llueve") manda eso (chequeo cada 30 s);
 * si está en automático, consulta Open-Meteo cada 3 min con umbral estricto de lluvia real.
 * Si todo falla, se asume que no llueve.
 */
export function useSurge(): SurgeInfo {
  const region = useRegion();
  const [night, setNight] = useState(false);
  const [raining, setRaining] = useState(false);
  const [christmasMode, setChristmasMode] = useState(true);

  useEffect(() => {
    const tick = () => setNight(isNightHour(boliviaHour()));
    tick();
    const t = setInterval(tick, 60_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    let dead = false;
    let lastMeteoMs = 0;
    let lastMeteoRain = false;
    const check = async () => {
      try {
        const o = await fetch('/api/weather', { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
        if (!dead && typeof o?.christmasMode === 'boolean') setChristmasMode(o.christmasMode);
        if (region.id === 'RIBERALTA' && (o?.mode === 'rain' || o?.mode === 'dry')) {
          if (!dead) setRaining(o.mode === 'rain');
          return;
        }
        const now = Date.now();
        if (lastMeteoMs > 0 && now - lastMeteoMs < METEO_REFRESH_MS) {
          if (!dead) setRaining(lastMeteoRain);
          return;
        }
        const j = await fetch(rainUrl(region.center.lat, region.center.lng), { cache: 'no-store' }).then((r) => r.json());
        lastMeteoMs = now;
        lastMeteoRain = rainFromWeather(j?.current);
        if (!dead) setRaining(lastMeteoRain);
      } catch { /* sin internet o sin clima: sin recargo por lluvia */ }
    };
    void check();
    const t = setInterval(check, WEATHER_MODE_REFRESH_MS);
    return () => { dead = true; clearInterval(t); };
  }, [region]);

  return { raining, night, christmasMode };
}
