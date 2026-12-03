'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion, useSpring, useTransform } from 'motion/react';
import { Gauge, Info, X } from 'lucide-react';
import { meterPrice, type MeterTariff } from '@/lib/fares';

const fmtKm = (km: number) => km.toFixed(2).replace('.', ',');

/** Número que sube suave (como un taxímetro de verdad). */
function Rolling({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const reduce = useReducedMotion();
  const spring = useSpring(value, { stiffness: 90, damping: 22 });
  useEffect(() => { spring.set(value); }, [spring, value]);
  const text = useTransform(spring, (v) => (decimals ? v.toFixed(decimals).replace('.', ',') : String(Math.round(v))));
  if (reduce) return <>{decimals ? value.toFixed(decimals).replace('.', ',') : Math.round(value)}</>;
  return <motion.span>{text}</motion.span>;
}

interface Props {
  meter: MeterTariff;
  km: number;
  /** Quién lo mira: cambia el texto de ayuda */
  role: 'PASSENGER' | 'DRIVER';
  /** El viaje ya empezó (si no, muestra "empieza al subir") */
  running: boolean;
  /** Bs que se suman aparte del taxímetro: recojo lejano y multa pendiente */
  extra?: number;
}

/**
 * Taxímetro km = Bs, igual en el celular del pasajero y del conductor.
 * El precio sale de la tarifa guardada en el viaje y los km que mide el GPS del conductor.
 */
export function TaxiMeter({ meter, km, role, running, extra = 0 }: Props) {
  const reduce = useReducedMotion();
  const [help, setHelp] = useState(false);
  const price = meterPrice(meter, km, extra);
  const atMin = Math.ceil(-1e-9 + meter.start + meter.perKm * km) < meter.min;
  // Medio km hasta el próximo boliviano: barrita de "falta poco"
  const nextBsKm = meter.perKm > 0 ? 1 / meter.perKm : 1;
  const progress = running ? ((km % nextBsKm) / nextBsKm) * 100 : 0;

  return (
    <section aria-label="Taxímetro" className="relative overflow-hidden rounded-3xl border border-gold-primary/40 bg-gradient-to-b from-[#1d1b06] to-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-black uppercase tracking-[0.14em] text-gold-primary">
          <Gauge className="h-4 w-4" aria-hidden /> Taxímetro
          {running && (
            <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] tracking-wider text-emerald-300">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" /> En vivo
            </span>
          )}
        </span>
        <button
          type="button" onClick={() => setHelp((v) => !v)} aria-expanded={help} aria-label={help ? 'Cerrar explicación' : '¿Cómo se calcula?'}
          className="grid h-9 w-9 place-items-center rounded-full bg-white/[0.06] text-text-secondary touch-manipulation active:scale-95"
        >
          {help ? <X className="h-4 w-4" /> : <Info className="h-4 w-4" />}
        </button>
      </div>

      <div className="mt-2 grid grid-cols-2 items-end gap-3">
        <div>
          <p className="text-xs font-semibold text-text-secondary">Recorrido</p>
          <p className="font-display text-3xl font-extrabold tabular-nums leading-none" aria-live="off">
            <Rolling value={km} decimals={2} /><span className="ml-1 text-base text-text-secondary">km</span>
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs font-semibold text-text-secondary">{role === 'PASSENGER' ? 'Vas pagando' : 'Vas ganando'}</p>
          <motion.p
            key={price}
            initial={reduce ? false : { scale: 1.12 }} animate={{ scale: 1 }} transition={{ type: 'spring', duration: 0.35, bounce: 0.4 }}
            className="font-display text-4xl font-extrabold tabular-nums leading-none text-gold-primary" aria-live="polite"
          >
            <span className="mr-1 text-lg">Bs</span><Rolling value={price} />
          </motion.p>
        </div>
      </div>

      {/* Camino: rayas que avanzan mientras el viaje corre + cuánto falta para el siguiente boliviano */}
      <div className="relative mt-3 h-2 overflow-hidden rounded-full bg-white/[0.06]" aria-hidden>
        <div className="absolute inset-y-0 left-0 rounded-full bg-gold-primary/70 transition-[width] duration-700 ease-out" style={{ width: `${progress}%` }} />
        {running && !reduce && <div className="meter-road absolute inset-0 opacity-25" />}
      </div>
      <p className="mt-2 text-xs text-text-secondary">
        {running
          ? atMin ? `Tarifa mínima Bs ${meter.min + (meter.surge || 0)} · desde aquí suma Bs ${String(meter.perKm).replace('.', ',')} por km` : `Bs ${meter.start} al subir + ${fmtKm(km)} km × Bs ${String(meter.perKm).replace('.', ',')}${meter.surge ? ` + Bs ${meter.surge} recargo` : ''}`
          : role === 'PASSENGER' ? 'Empieza a contar cuando el conductor inicie el viaje.' : 'Empieza a contar cuando toques "Iniciar viaje".'}
      </p>

      <AnimatePresence initial={false}>
        {help && (
          <motion.div
            initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }} className="overflow-hidden"
          >
            <div className="mt-3 space-y-1.5 rounded-2xl bg-black/30 p-3 text-[13px] leading-snug text-white/85">
              {role === 'PASSENGER' ? (
                <>
                  <p><b>¿Por qué taxímetro?</b> Tu destino no tiene un punto en el mapa, así que la app no sabe de antemano cuántos km son.</p>
                  <p>Se cobra igual de justo: <b>Bs {meter.start} al subir + Bs {String(meter.perKm).replace('.', ',')} por cada km</b> que avance el vehículo{meter.surge ? `, más Bs ${meter.surge} de recargo` : ''}. Mínimo Bs {meter.min + (meter.surge || 0)}.</p>
                  <p>El conductor ve <b>exactamente lo mismo</b> en su celular. Al llegar pagas lo que marque.</p>
                </>
              ) : (
                <>
                  <p><b>El pasajero no marcó su destino en el mapa.</b> El precio se mide con tu GPS desde que tocas “Iniciar viaje”.</p>
                  <p>Cobras <b>Bs {meter.start} + Bs {String(meter.perKm).replace('.', ',')} por km</b>{meter.surge ? ` + Bs ${meter.surge} de recargo` : ''}. Mínimo Bs {meter.min + (meter.surge || 0)}. El pasajero lo ve en vivo.</p>
                  <p>Deja el GPS encendido y la app abierta durante el viaje.</p>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
