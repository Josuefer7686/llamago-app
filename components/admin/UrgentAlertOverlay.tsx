'use client';

import { PhoneCall } from 'lucide-react';

/**
 * Pantalla 6 (60 fps matte OLED, sin blur ni animate-ping): Alerta Urgente.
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
      className="fixed inset-0 z-50 flex flex-col bg-[#05080B]"
    >
      <div className="bg-[#F43F5E] py-2 text-center text-xs font-black uppercase tracking-wider text-white">
        SIN RESPONDER · {minutesWaiting} min
      </div>

      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <div className="w-full max-w-xs rounded-2xl border border-[#1F2937] bg-[#0E141B] p-6">
          <div className="mx-auto grid h-20 w-20 place-items-center rounded-full border-2 border-[#F43F5E] bg-[#161E27]">
            <PhoneCall className="h-9 w-9 text-[#F43F5E]" aria-hidden />
          </div>

          <h2 className="mt-5 font-display text-2xl font-extrabold text-[#F9FAFB]">Alerta Urgente</h2>
          <p className="mt-2 text-sm text-[#9CA3AF]">
            {clientName} espera un asesor en WhatsApp
          </p>

          <button
            type="button"
            onClick={onRespond}
            className="mt-6 h-12 w-full rounded-xl bg-[#22C55E] text-sm font-black text-[#05080B]"
          >
            Responder ahora
          </button>
          <button
            type="button"
            onClick={onSnooze}
            className="mt-2.5 h-11 w-full rounded-xl border border-[#1F2937] bg-[#161E27] text-sm font-semibold text-[#F9FAFB]"
          >
            Posponer
          </button>
        </div>
      </div>
    </div>
  );
}
