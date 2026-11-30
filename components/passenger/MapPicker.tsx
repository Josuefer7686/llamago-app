'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Check, Crosshair, MapPin } from 'lucide-react';
import { inServiceArea } from '@/lib/places';
import type { DestinationOption } from '@/services/mockData';
import { haptics } from '@/utils/haptics';

type Point = { lat: number; lng: number };
type Addr = { title: string; sub: string };

/** Nombre de calle/barrio del punto (OpenStreetMap, gratis). Si falla, queda "Punto en el mapa". */
async function reverse(p: Point, signal: AbortSignal): Promise<Addr> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${p.lat}&lon=${p.lng}&zoom=18&accept-language=es`;
  const j = await fetch(url, { signal }).then((r) => r.json());
  const a = j?.address || {};
  const street = [a.road, a.house_number].filter(Boolean).join(' ');
  const area = a.neighbourhood || a.suburb || a.quarter || a.hamlet || '';
  const title = (j?.name && j.name !== a.road ? j.name : '') || street || area || 'Punto en el mapa';
  const sub = [title !== area ? area : '', a.city || a.town || a.village || 'Riberalta'].filter(Boolean).join(', ');
  return { title, sub };
}

/**
 * "Elegir en el mapa": un pin fijo en el centro; la persona mueve el mapa debajo.
 * El pin se levanta mientras el mapa se mueve y baja al soltar.
 */
export function MapPicker({ onConfirm, onCancel }: { onConfirm: (d: DestinationOption) => void; onCancel: () => void }) {
  const reduce = useReducedMotion();
  const [point, setPoint] = useState<Point | null>(null);
  const [moving, setMoving] = useState(false);
  const [addr, setAddr] = useState<Addr | null>(null);
  const [loading, setLoading] = useState(false);
  const ctrl = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const onCenter = (e: Event) => { setMoving(false); setLoading(true); setPoint((e as CustomEvent<Point>).detail); };
    const onStart = () => setMoving(true);
    window.addEventListener('llamago:map_center', onCenter);
    window.addEventListener('llamago:map_move_start', onStart);
    window.dispatchEvent(new Event('llamago:map_center_request'));
    return () => {
      window.removeEventListener('llamago:map_center', onCenter);
      window.removeEventListener('llamago:map_move_start', onStart);
    };
  }, []);

  // Busca el nombre de la calle un rato después de soltar (máx. 1 consulta por segundo, como pide OpenStreetMap)
  useEffect(() => {
    if (!point) return;
    if (timer.current) clearTimeout(timer.current);
    ctrl.current?.abort();
    timer.current = setTimeout(() => {
      const c = new AbortController();
      ctrl.current = c;
      reverse(point, c.signal)
        .then((a) => { setAddr(a); setLoading(false); })
        .catch((e) => { if ((e as Error).name !== 'AbortError') { setAddr({ title: 'Punto en el mapa', sub: 'Riberalta' }); setLoading(false); } });
    }, 900);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [point]);

  useEffect(() => () => ctrl.current?.abort(), []);

  const outside = point ? !inServiceArea(point.lat, point.lng) : false;
  const ready = !!point && !moving && !outside;

  const confirm = () => {
    if (!point || !ready) return;
    haptics.impact();
    onConfirm({
      id: 'map-pick',
      name: addr?.title || 'Punto en el mapa',
      address: `Marcado en el mapa${addr?.sub ? ` · ${addr.sub}` : ''}`,
      lat: point.lat,
      lng: point.lng,
    });
  };

  return (
    <>
      {/* Pin fijo en el centro del mapa: su punta marca el lugar */}
      <div className="pointer-events-none absolute inset-0 z-10" aria-hidden>
        <div className="absolute left-1/2 top-1/2">
          <span className={`absolute left-1/2 top-0 h-2 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/50 blur-[2px] transition-transform duration-200 ${moving ? 'scale-75 opacity-60' : ''}`} />
          <motion.div
            animate={reduce ? undefined : { y: moving ? -14 : 0 }}
            transition={{ type: 'spring', duration: 0.35, bounce: moving ? 0 : 0.35 }}
            className="absolute bottom-0 left-1/2 -translate-x-1/2"
          >
            <svg width="44" height="56" viewBox="0 0 44 56" className="drop-shadow-[0_6px_10px_rgba(0,0,0,0.6)]">
              <path d="M22 55C22 55 4 33 4 21a18 18 0 0 1 36 0c0 12-18 34-18 34z" fill="#FCEA0D" stroke="#0C0C0C" strokeWidth="3" />
              <circle cx="22" cy="21" r="7" fill="#0C0C0C" />
            </svg>
          </motion.div>
        </div>
      </div>

      {/* Tarjeta de abajo */}
      <motion.div
        initial={reduce ? false : { y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
        className="absolute inset-x-0 bottom-0 z-20 mx-auto w-full max-w-[430px] px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        <div className="mb-3 flex justify-end">
          <button
            type="button" aria-label="Ir a mi ubicación"
            onClick={() => { haptics.selection(); window.dispatchEvent(new Event('llamago:recenter_map')); }}
            className="grid h-12 w-12 place-items-center rounded-full border border-white/20 bg-background/90 shadow-[0_8px_24px_-6px_rgba(0,0,0,0.8)] touch-manipulation active:scale-95"
          >
            <Crosshair className="h-5 w-5" />
          </button>
        </div>
        <div className="rounded-3xl border border-white/10 bg-surface/95 p-4 shadow-2xl backdrop-blur-xl">
          <p className="text-xs font-semibold text-text-secondary">Mueve el mapa hasta poner el pin donde vas</p>
          <div className="mt-2 flex min-h-12 items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gold-primary/15 text-gold-primary"><MapPin className="h-5 w-5" aria-hidden /></span>
            <span className="min-w-0 flex-1" aria-live="polite">
              {outside ? (
                <span className="block text-[15px] font-bold text-red-300">Ese punto está fuera de la zona</span>
              ) : moving || loading || !addr ? (
                <span className="block h-4 w-40 animate-pulse rounded bg-white/10" />
              ) : (
                <>
                  <span className="block truncate text-[15px] font-bold">{addr.title}</span>
                  <span className="block truncate text-[13px] text-text-secondary">{addr.sub}</span>
                </>
              )}
            </span>
          </div>
          <button
            type="button" onClick={confirm} disabled={!ready}
            className="mt-3 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-gold-primary font-black text-background shadow-[0_10px_24px_-8px_rgba(252,234,13,0.55)] touch-manipulation transition-[transform,opacity] active:scale-[0.98] disabled:opacity-50"
          >
            <Check className="h-5 w-5" strokeWidth={3} aria-hidden /> Ir a este punto
          </button>
          <button type="button" onClick={onCancel} className="mt-1 min-h-11 w-full text-sm font-semibold text-text-secondary touch-manipulation">Cancelar</button>
        </div>
      </motion.div>
    </>
  );
}
