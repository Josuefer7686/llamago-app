'use client';

import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Lottie } from 'lottie-react';

const BULB_COLORS = ['#FCEA0D', '#EF4444', '#10B981', '#FFE4B5'];

/** Guirnalda superior animada de luces navideñas cálidas y nítidas en cualquier pantalla. */
export function ChristmasLightsBar({ enabled }: { enabled?: boolean }) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const t = setInterval(() => setTick((n) => (n + 1) % 4), 750);
    return () => clearInterval(t);
  }, [enabled]);

  if (!enabled) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-40 mx-auto flex h-5 max-w-[460px] justify-around overflow-hidden px-3">
      {Array.from({ length: 14 }).map((_, i) => {
        const lit = i % 4 === tick || (i + 2) % 4 === tick;
        const c = BULB_COLORS[i % BULB_COLORS.length];
        return (
          <span
            key={i}
            className="mt-0.5 h-2.5 w-2 shrink-0 rounded-b-full transition-all duration-500"
            style={{
              backgroundColor: c,
              opacity: lit ? 0.95 : 0.3,
              boxShadow: lit ? `0 0 10px ${c}` : 'none',
            }}
          />
        );
      })}
    </div>
  );
}

/** Nieve navideña ligera con Lottie cayendo suavemente sobre la pantalla o mapa. */
export function ChristmasSnowOverlay({ enabled }: { enabled?: boolean }) {
  if (!enabled) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-20 overflow-hidden opacity-75">
      <Lottie
        src="/animations/snow_fall.json"
        autoplay
        loop
        className="h-full w-full"
        rendererSettings={{ preserveAspectRatio: 'xMidYMid slice' }}
      />
    </div>
  );
}

/** Trineo de Papá Noel con renos y estela dorada Lottie cruzando la parte alta del mapa. */
export function SantaSleighSky({ enabled }: { enabled?: boolean }) {
  if (!enabled) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-16 z-20 h-14 overflow-hidden">
      <motion.div
        initial={{ x: '-180px', opacity: 0 }}
        animate={{ x: '115vw', opacity: [0, 0.95, 0.95, 0] }}
        transition={{ duration: 10, repeat: Infinity, repeatDelay: 5, ease: 'easeInOut' }}
        className="relative inline-flex items-center"
      >
        <div className="pointer-events-none -mr-8 h-11 w-24">
          <Lottie src="/animations/santa_sleigh.json" autoplay loop className="h-full w-full" />
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/christmas/map-santa-sleigh.png"
          alt=""
          className="h-12 w-auto object-contain drop-shadow-[0_4px_12px_rgba(252,234,13,0.45)]"
        />
      </motion.div>
    </div>
  );
}
