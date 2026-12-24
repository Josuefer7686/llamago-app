'use client';

import { PhoneCall } from 'lucide-react';

/**
 * Pantalla 6: Alerta Urgente (notificación tipo llamada entrante cuando un chat lleva ≥ 5 min sin respuesta).
 */
export function UrgentAlertOverlay({
  clientName,
  minutesWaiting,
  onRespond,
  onSnooze,
}: {
  clientName: string;
  minutesWaiting: number;
  onRespond: () => void;
  onSnooze: () => void;
}) {
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label="Alerta urgente de chat sin responder"
      className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-[#05080B]/95 px-6 pb-12 pt-20 text-center backdrop-blur-2xl"
    >
      <div className="my-auto flex flex-col items-center">
        {/* Aros concéntricos pulsantes rojo-dorado */}
        <div className="relative grid h-48 w-48 place-items-center">
          <span className="absolute inset-0 animate-ping rounded-full border border-rose-500/25 [animation-duration:2.4s]" />
          <span className="absolute inset-5 rounded-full border border-rose-500/35 bg-rose-500/[0.06]" />
          <span className="absolute inset-10 rounded-full border border-[#FFC61A]/45 bg-[#FFC61A]/[0.08]" />
          <div className="relative grid h-20 w-20 place-items-center rounded-full border border-[#FFC61A]/70 bg-gradient-to-br from-[#FFC61A]/30 to-rose-500/20 shadow-[0_0_40px_rgba(244,63,94,0.4)]">
            <PhoneCall className="h-9 w-9 text-[#FFD84D]" aria-hidden />
          </div>
        </div>

        <p className="mt-6 text-xs font-extrabold uppercase tracking-[0.14em] text-rose-400">
          SIN RESPONDER · {minutesWaiting} min
        </p>
        <h2 className="mt-2 font-display text-3xl font-extrabold text-white">Alerta Urgente</h2>
        <p className="mt-2 max-w-xs text-sm text-white/65">
          {clientName} espera un asesor en WhatsApp
        </p>
      </div>

      <div className="flex w-full max-w-xs flex-col gap-3">
        <button
          type="button"
          onClick={onRespond}
          className="h-13 w-full rounded-full bg-emerald-500 text-sm font-black text-[#05080B] shadow-[0_0_30px_rgba(34,197,94,0.4)] transition active:scale-[0.98]"
        >
          Responder ahora
        </button>
        <button
          type="button"
          onClick={onSnooze}
          className="h-12 w-full rounded-full border border-white/12 bg-white/[0.06] text-sm font-semibold text-white/85 backdrop-blur-xl transition active:scale-[0.98]"
        >
          Posponer
        </button>
      </div>
    </div>
  );
}
