'use client';

import { motion } from 'motion/react';
import { Lottie } from 'lottie-react';

/** Guirnalda superior animada con Lottie de luces cálidas navideñas. */
export function ChristmasLightsBar({ enabled }: { enabled?: boolean }) {
  if (!enabled) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-40 h-6 overflow-hidden">
      <Lottie
        src="/animations/christmas_lights.json"
        autoplay
        loop
        className="h-full w-full"
        rendererSettings={{ preserveAspectRatio: 'none' }}
      />
    </div>
  );
}

/** Nieve navideña ligera con Lottie cayendo sobre la pantalla o mapa. */
export function ChristmasSnowOverlay({ enabled }: { enabled?: boolean }) {
  if (!enabled) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-20 overflow-hidden opacity-80">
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
