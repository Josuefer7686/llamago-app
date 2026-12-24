'use client';

import { Lock } from 'lucide-react';

/**
 * Pantalla 7 (60 fps matte OLED, sin blur): Acceso restringido.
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
      <div className="w-full max-w-sm rounded-2xl border border-[#1F2937] bg-[#0E141B] px-6 py-8 text-center">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-full border border-[#FFC61A]/40 bg-[#161E27]">
          <Lock className="h-8 w-8 text-[#FFC61A]" aria-hidden />
        </div>

        <h2 className="mt-5 font-display text-xl font-extrabold leading-snug text-[#F9FAFB]">
          Lo siento, esta sección es solo para administradores
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-[#9CA3AF]">
          Tu perfil de Manager tiene acceso a Resumen, WhatsApp y Redes Sociales.
        </p>

        <button
          type="button"
          onClick={onGoWhatsApp}
          className="mt-6 h-12 w-full rounded-xl bg-[#FFC61A] text-sm font-black text-[#05080B]"
        >
          Volver a WhatsApp
        </button>

        <button
          type="button"
          onClick={onGoOverview}
          className="mt-3 text-xs font-semibold text-[#9CA3AF] hover:text-white"
        >
          Ir a Resumen
        </button>
      </div>
    </div>
  );
}
