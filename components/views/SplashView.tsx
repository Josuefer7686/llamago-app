'use client';

import { motion } from 'motion/react';
import { IosSpinner } from '@/components/shared/IosSpinner';

export const SplashView = () => {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.02 }}
      transition={{ duration: 0.35, ease: [0.23, 1, 0.32, 1] }}
      className="relative flex h-full min-h-[100dvh] w-full select-none flex-col items-center justify-between overflow-hidden bg-black px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(2rem,env(safe-area-inset-top))]"
    >
      {/* Espacio superior para centrar ópticamente la intro de JEFAR */}
      <div className="h-8" aria-hidden />

      {/* Intro animada oficial de JEFAR integrada sin bordes sobre negro puro */}
      <motion.div
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.45, ease: [0.23, 1, 0.32, 1] }}
        className="relative flex w-full max-w-[380px] flex-1 items-center justify-center"
      >
        <picture className="block w-full">
          <source srcSet="/jefar-intro.webp" type="image/webp" />
          <img
            src="/jefar-intro.gif"
            alt="JEFAR · LlamaGO"
            className="mx-auto h-auto w-full max-w-[360px] object-contain"
          />
        </picture>
      </motion.div>

      {/* Pie minimalista estilo iOS */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.35, duration: 0.4, ease: [0.23, 1, 0.32, 1] }}
        className="flex flex-col items-center gap-3 pb-2"
      >
        <IosSpinner size="sm" color="gold" />
        <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-white/45">
          LlamaGO · By JEFAR
        </p>
      </motion.div>
    </motion.div>
  );
};
