'use client';

import { motion } from 'motion/react';

const RAIN_DROPS = Array.from({ length: 28 }, (_, i) => ({
  id: i,
  left: `${(i * 3.7 + (i % 3) * 1.1) % 100}%`,
  delay: `${(i % 9) * 0.14}s`,
  duration: `${0.72 + (i % 4) * 0.14}s`,
  height: 16 + (i % 4) * 5,
  opacity: 0.25 + (i % 3) * 0.14,
}));

/**
 * Efecto atmosférico de lluvia con nubes oscuras, gotas diagonales y relámpagos suaves
 * cuando el clima lluvioso está activo (`surge.raining`). 100 % GPU (transform + opacity).
 */
export function RainStormOverlay({ enabled }: { enabled: boolean }) {
  if (!enabled) return null;

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 z-[410] overflow-hidden"
    >
      {/* Nubes de tormenta en la parte superior */}
      <motion.div
        animate={{ x: ['-4%', '4%', '-4%'] }}
        transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -left-16 -top-12 h-36 w-[135%] rounded-full bg-gradient-to-b from-[#09101D]/90 via-[#152238]/65 to-transparent blur-2xl"
      />
      <motion.div
        animate={{ x: ['5%', '-5%', '5%'] }}
        transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -right-12 -top-8 h-28 w-[90%] rounded-full bg-gradient-to-b from-[#1E293B]/80 via-[#0F172A]/45 to-transparent blur-xl"
      />

      {/* Relámpago sutil ocasional */}
      <motion.div
        animate={{ opacity: [0, 0, 0.32, 0.04, 0.22, 0, 0] }}
        transition={{
          duration: 7.5,
          times: [0, 0.72, 0.74, 0.76, 0.78, 0.82, 1],
          repeat: Infinity,
          ease: 'linear',
        }}
        className="absolute inset-0 bg-gradient-to-b from-[#BAE6FD]/45 via-[#7DD3FC]/12 to-transparent"
      />

      {/* Gotas de lluvia diagonales GPU-only */}
      <div className="absolute inset-0 -skew-x-12">
        {RAIN_DROPS.map((d) => (
          <span
            key={d.id}
            style={{
              left: d.left,
              height: `${d.height}px`,
              opacity: d.opacity,
              animation: `ll-rain-fall ${d.duration} linear ${d.delay} infinite`,
            }}
            className="absolute -top-8 w-[1.5px] rounded-full bg-gradient-to-b from-transparent via-[#7DD3FC] to-[#E0F2FE]"
          />
        ))}
      </div>
    </div>
  );
}
