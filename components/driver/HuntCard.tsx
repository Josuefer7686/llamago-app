'use client';

import { useMemo, useState } from 'react';
import { Flame, Navigation, Info, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useHotspots, type HotspotData } from '@/hooks/useHotspots';
import { distanceKm } from '@/lib/delivery';
import { fmtDist } from '@/lib/dispatch';
import { haptics } from '@/utils/haptics';
import { startNav } from '@/lib/nav/store';

/**
 * "Zona de caza": la mejor zona caliente para esperar viajes, mezclando qué tan caliente está
 * y qué tan cerca queda (una zona tibia a 300 m puede convenir más que una caliente a 4 km).
 */
export function HuntCard({ here, data }: { here: { lat: number; lng: number } | null; data?: HotspotData }) {
  const reduce = useReducedMotion();
  const live = useHotspots(!data, 'ride');
  const { hotspots, learned } = data ?? live;
  const [help, setHelp] = useState(false);

  const best = useMemo(() => {
    if (!hotspots.length) return null;
    return hotspots
      .map((h) => { const km = here ? distanceKm(here, h) : null; return { h, km, value: h.heat / (1 + (km ?? 2) * 0.6) }; })
      .sort((a, b) => b.value - a.value)[0];
  }, [hotspots, here]);

  if (!best) return null;
  const { h, km } = best;
  const inside = km != null && km < 0.3;

  return (
    <div className="rounded-2xl border border-orange-400/40 bg-gradient-to-r from-orange-500/15 to-transparent p-3">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-orange-500/20 text-orange-300">
          <Flame className={`h-5 w-5 ${reduce ? '' : 'animate-pulse'}`} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-black uppercase tracking-wider text-orange-300">{inside ? 'Estás en zona caliente' : h.suggested || !learned ? 'Zona típica con movimiento' : 'Zona de caza recomendada'}</p>
          <p className="truncate text-[15px] font-bold text-white">{h.name || 'Zona caliente'}</p>
          <p className="text-xs text-text-secondary">
            {km != null && !inside ? `A ${fmtDist(km)} · ` : ''}
            {h.suggested || !learned ? 'Aún aprendiendo de los viajes' : `${h.atThisHour} pedido${h.atThisHour === 1 ? '' : 's'} a esta hora`}
          </p>
        </div>
        <button type="button" onClick={() => setHelp((v) => !v)} aria-label={help ? 'Cerrar explicación' : '¿Qué es esto?'} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/[0.06] text-text-secondary touch-manipulation">
          {help ? <X className="h-4 w-4" /> : <Info className="h-4 w-4" />}
        </button>
      </div>
      <AnimatePresence initial={false}>
        {help && (
          <motion.p
            initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
            className="mt-2 overflow-hidden rounded-xl bg-black/30 p-2.5 text-[12.5px] leading-snug text-white/85"
          >
            LlamaGO mira dónde se pidieron más viajes <b>a esta misma hora</b> en las últimas semanas. Si esperas cerca de las zonas con 🔥, te llegan más viajes y <b>primero que a otros</b>, porque los pedidos avisan antes a los conductores más cercanos.
          </motion.p>
        )}
      </AnimatePresence>
      {!inside && (
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => { haptics.selection(); window.dispatchEvent(new CustomEvent('llamago:recenter_map', { detail: { lat: h.lat, lng: h.lng } })); }}
            className="min-h-10 rounded-xl bg-white/[0.07] text-sm font-bold touch-manipulation active:scale-[0.97]"
          >
            Ver en el mapa
          </button>
          <button
            type="button"
            onClick={() => { haptics.impact(); startNav({ lat: h.lat, lng: h.lng, name: h.name || 'Zona caliente', kind: 'hunt' }); }}
            className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-orange-400 text-sm font-black text-background touch-manipulation active:scale-[0.97]"
          >
            <Navigation className="h-4 w-4" aria-hidden /> Ir allá
          </button>
        </div>
      )}
    </div>
  );
}
