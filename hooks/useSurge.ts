'use client';

import { useEffect, useState } from 'react';
import { boliviaHour, isNightHour, isRainCode, type SurgeInfo } from '@/lib/surge';

const RAIN_URL =
  'https://api.open-meteo.com/v1/forecast?latitude=-11.0&longitude=-66.06&current=precipitation,weather_code';
const REFRESH_MS = 5 * 60 * 1000;

/** ¿Es de noche? ¿Está lloviendo en Riberalta? Se renueva solo. Si falla el clima, se asume que no llueve. */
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
        const r = await fetch(RAIN_URL, { cache: 'no-store' });
        const j = await r.json();
        const c = j?.current;
        if (!dead && c) setRaining(Number(c.precipitation) > 0.1 || isRainCode(Number(c.weather_code)));
      } catch { /* sin internet o sin clima: sin recargo por lluvia */ }
    };
    void check();
    const t = setInterval(check, REFRESH_MS);
    return () => { dead = true; clearInterval(t); };
  }, []);

  return { raining, night };
}
