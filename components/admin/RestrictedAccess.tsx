'use client';

import { Lock } from 'lucide-react';

/**
 * Pantalla 7: Acceso restringido ("Lo siento, esta sección es solo para administradores").
 */
export function RestrictedAccess({
  onGoWhatsApp,
  onGoOverview,
}: {
  onGoWhatsApp: () => void;
  onGoOverview: () => void;
}) {
  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-[28px] border border-white/10 bg-[#0B1116]/80 px-6 py-8 text-center backdrop-blur-2xl shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)]">
        <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-[#FFC61A]/15 shadow-[0_0_40px_rgba(255,198,26,0.28)]">
          <Lock className="h-10 w-10 text-[#FFC61A]" aria-hidden />
        </div>

        <h2 className="mt-5 font-display text-xl font-extrabold leading-snug text-white">
          Lo siento, esta sección es solo para administradores
        </h2>
        <p className="mt-2.5 text-xs leading-relaxed text-white/60">
          Tu perfil de Manager tiene acceso a Resumen, WhatsApp y Redes Sociales.
        </p>

        <button
          type="button"
          onClick={onGoWhatsApp}
          className="mt-6 h-12 w-full rounded-full bg-[#FFC61A] text-sm font-black text-[#05080B] shadow-[0_0_24px_rgba(255,198,26,0.3)] transition active:scale-[0.98]"
        >
          Volver a WhatsApp
        </button>

        <button
          type="button"
          onClick={onGoOverview}
          className="mt-3.5 text-xs font-semibold text-white/60 transition hover:text-white"
        >
          Ir a Resumen
        </button>
      </div>
    </div>
  );
}
