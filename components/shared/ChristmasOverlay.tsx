'use client';

import { useEffect, useState } from 'react';
import { motion } from 'motion/react';

const BULB_COLORS = ['#FCEA0D', '#EF4444', '#10B981', '#FFE4B5'];

/** Guirnalda superior animada de luces navideñas cálidas. No bloquea ningún toque. */
export function ChristmasLightsBar({ enabled }: { enabled?: boolean }) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const t = setInterval(() => setTick((n) => (n + 1) % 4), 700);
    return () => clearInterval(t);
  }, [enabled]);

  if (!enabled) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-40 flex h-5 justify-around overflow-hidden px-2">
      {Array.from({ length: 16 }).map((_, i) => {
        const lit = i % 4 === tick || (i + 2) % 4 === tick;
        const c = BULB_COLORS[i % BULB_COLORS.length];
        return (
          <span
            key={i}
            className="mt-0.5 h-2.5 w-2 rounded-b-full transition-all duration-500"
            style={{
              backgroundColor: c,
              opacity: lit ? 0.95 : 0.35,
              boxShadow: lit ? `0 0 10px ${c}` : 'none',
            }}
          />
        );
      })}
    </div>
  );
}

/** Copos de nieve discretos cayendo sobre la pantalla o mapa. */
export function ChristmasSnowOverlay({ enabled }: { enabled?: boolean }) {
  if (!enabled) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      {Array.from({ length: 18 }).map((_, i) => {
        const left = `${(i * 19 + 7) % 96}%`;
        const delay = (i * 0.45) % 4;
        const duration = 6 + (i % 4) * 1.5;
        return (
          <motion.span
            key={i}
            initial={{ y: -12, opacity: 0 }}
            animate={{ y: '105vh', opacity: [0, 0.75, 0.75, 0] }}
            transition={{ duration, delay, repeat: Infinity, ease: 'linear' }}
            className="absolute top-0 h-1.5 w-1.5 rounded-full bg-white/80"
            style={{ left }}
          />
        );
      })}
    </div>
  );
}

/** Trineo de Papá Noel con renos deslizándose suavemente por la parte alta del mapa. */
export function SantaSleighSky({ enabled }: { enabled?: boolean }) {
  if (!enabled) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-16 z-20 overflow-hidden h-12">
      <motion.div
        initial={{ x: '-160px', opacity: 0 }}
        animate={{ x: '115vw', opacity: [0, 0.95, 0.95, 0] }}
        transition={{ duration: 10, repeat: Infinity, repeatDelay: 5, ease: 'easeInOut' }}
        className="inline-flex items-center gap-1.5 rounded-full border border-gold-primary/30 bg-black/55 px-3 py-1 text-xs font-black text-gold-primary shadow-lg backdrop-blur-sm"
      >
        <span>🎅🛷✨</span>
        <span className="text-[11px] text-white/90">🦌🦌🦌</span>
      </motion.div>
    </div>
  );
}
