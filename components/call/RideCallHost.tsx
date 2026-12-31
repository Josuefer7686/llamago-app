'use client';

import { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Mic, MicOff, Phone, PhoneOff, ShieldCheck } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { MAX_CALL_SECONDS, useRideCall } from './useRideCall';

function fmtTime(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Host global de llamadas de voz dentro de la app (WebRTC P2P, máx. 10 min).
 * Muestra la Isla Dinámica de llamada con barras de audio verdes SOLO durante llamadas activas.
 */
export function RideCallHost() {
  const { activeTrip, assignedDriver, user, role } = useAppStore();
  const rideId = activeTrip?.id;

  const defaultPeerName =
    role === 'PASSENGER'
      ? assignedDriver?.name || activeTrip?.driver?.name || 'Conductor LlamaGO'
      : activeTrip?.passengerName || 'Pasajero LlamaGO';

  const {
    phase,
    muted,
    elapsedSec,
    peerName,
    errorMsg,
    clearError,
    needMicConsent,
    confirmMicConsent,
    cancelMicConsent,
    requestStartCall,
    requestAnswerCall,
    toggleMute,
    endCall,
    bindRemoteAudio,
  } = useRideCall({
    rideId,
    role,
    myName: user?.name || (role === 'DRIVER' ? 'Conductor LlamaGO' : 'Pasajero LlamaGO'),
  });

  // Escucha el evento global para iniciar llamada desde el botón de teléfono en Chat o Viaje
  useEffect(() => {
    const onStart = (ev: Event) => {
      const custom = (ev as CustomEvent<{ peerName?: string }>).detail;
      requestStartCall(custom?.peerName || defaultPeerName);
    };
    window.addEventListener('llamago:start_call', onStart);
    return () => window.removeEventListener('llamago:start_call', onStart);
  }, [requestStartCall, defaultPeerName]);

  const remainingWarning = phase === 'connected' && MAX_CALL_SECONDS - elapsedSec <= 60;

  return (
    <>
      <audio ref={bindRemoteAudio} autoPlay playsInline className="hidden" />

      {/* Isla Dinámica de Llamada (entrante, llamando o en curso) */}
      <AnimatePresence>
        {phase !== 'idle' && (
          <div className="fixed top-2.5 left-1/2 -translate-x-1/2 z-[120] w-[92%] max-w-[400px] pointer-events-auto">
            <motion.div
              initial={{ y: -72, opacity: 0, scale: 0.78 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: -72, opacity: 0, scale: 0.82 }}
              transition={{ type: 'spring', stiffness: 440, damping: 28 }}
              className="rounded-[26px] border border-[#22C55E]/45 bg-[#090A08]/[0.98] px-3.5 py-2.5 text-white shadow-[0_18px_44px_rgba(0,0,0,0.88)] backdrop-blur-2xl"
            >
              <div className="flex items-center gap-3">
                {/* Icono de llamada */}
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#22C55E]/20 text-[#4ADE80]">
                  <Phone className="h-5 w-5" />
                </div>

                {/* Estado + tiempo */}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-extrabold text-white">
                    {peerName || defaultPeerName}
                  </p>
                  <p className={`text-[11.5px] font-semibold tabular-nums ${remainingWarning ? 'text-[#FFEB12]' : 'text-[#4ADE80]'}`}>
                    {phase === 'ringing' && 'Llamada entrante LlamaGO…'}
                    {phase === 'calling' && 'Marcando… esperando respuesta'}
                    {phase === 'connected' &&
                      `${fmtTime(Math.max(0, MAX_CALL_SECONDS - elapsedSec))} restantes${remainingWarning ? ' · <1 min' : ''}`}
                  </p>
                </div>

                {/* Controles según estado */}
                {phase === 'ringing' ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void endCall(true)}
                      aria-label="Rechazar llamada"
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-rose-600 text-white active:scale-90 transition"
                    >
                      <PhoneOff className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={requestAnswerCall}
                      aria-label="Contestar llamada"
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-[#22C55E] text-[#051B0D] active:scale-90 transition"
                    >
                      <Phone className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 shrink-0">
                    {/* Ecualizador de audio verde (exclusivo para llamada activa) */}
                    {phase === 'connected' && !muted && (
                      <div className="flex h-4 items-end gap-[2.5px] pr-1" aria-hidden>
                        {[0, 0.16, 0.32].map((delay, i) => (
                          <motion.span
                            key={i}
                            animate={{ scaleY: [0.3, 1, 0.4] }}
                            transition={{ duration: 0.78, repeat: Infinity, delay, ease: 'easeInOut' }}
                            className="h-3.5 w-[2.5px] origin-bottom rounded-full bg-[#4ADE80]"
                          />
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={toggleMute}
                      aria-label={muted ? 'Activar micrófono' : 'Silenciar micrófono'}
                      className={`flex h-9 w-9 items-center justify-center rounded-full border active:scale-90 transition ${
                        muted
                          ? 'border-[#FFEB12]/50 bg-[#FFEB12]/20 text-[#FFEB12]'
                          : 'border-white/15 bg-white/10 text-white'
                      }`}
                    >
                      {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => void endCall(true)}
                      aria-label="Colgar llamada"
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-rose-600 text-white active:scale-90 transition"
                    >
                      <PhoneOff className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Aviso de error breve */}
      <AnimatePresence>
        {errorMsg && (
          <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[125] w-[90%] max-w-[380px]">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              onClick={clearError}
              className="rounded-2xl border border-rose-500/40 bg-[#1A1012]/95 px-4 py-3 text-center text-xs font-bold text-rose-200 shadow-2xl backdrop-blur-xl"
            >
              {errorMsg}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Divulgación prominente del micrófono (cumplimiento Google Play y App Store) */}
      <AnimatePresence>
        {needMicConsent && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[130] flex items-end justify-center bg-black/75 p-4 pb-safe backdrop-blur-sm sm:items-center"
            role="dialog"
            aria-modal="true"
            aria-label="Permiso de micrófono para llamada"
          >
            <motion.div
              initial={{ y: 36, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 36, opacity: 0 }}
              className="w-full max-w-sm rounded-[28px] border border-[#F5C542]/35 bg-[#121310] p-5 text-white shadow-2xl space-y-4"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFEB12]/16 text-[#FFEB12]">
                  <Mic className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-display text-base font-black text-white">Uso del micrófono</h3>
                  <p className="text-[11.5px] text-[#A8A8A0]">Llamada directa dentro de LlamaGO</p>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-[#D8D8CE]">
                LlamaGO solicitará acceso a tu <strong className="text-white">micrófono</strong> únicamente para realizar llamadas de voz en tiempo real con tu conductor o pasajero durante un viaje activo.
              </p>

              <div className="rounded-2xl border border-white/10 bg-[#181915] p-3 text-[11.5px] text-[#B8B8AE] space-y-1">
                <p className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[#FFEB12]" />
                  <span>Duración máxima de 10 minutos · No grabamos tu audio.</span>
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={cancelMicConsent}
                  className="min-h-11 rounded-2xl border border-white/12 bg-white/[0.05] text-xs font-bold text-white"
                >
                  Ahora no
                </button>
                <button
                  type="button"
                  onClick={confirmMicConsent}
                  className="min-h-11 rounded-2xl bg-[#FFEB12] text-xs font-black text-[#090A08]"
                >
                  Continuar
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
