'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Flag, Loader2, X } from 'lucide-react';
import { auth } from '@/lib/firebase';
import { useAppStore } from '@/store/useAppStore';
import { haptics } from '@/utils/haptics';

const REPORT_REASONS = [
  'Foto falsa o no está en el lugar',
  'Cobro indebido / me cobran de más',
  'Demora injustificada',
  'Trato grosero o inapropiado',
  'Pedido incorrecto o incompleto',
  'Otro problema',
] as const;

export interface ReportRecentMessage {
  sender: string;
  text: string;
  hasImage?: boolean;
}

interface Props {
  service: 'TAXI' | 'DELIVERY' | 'MANDADO';
  refId: string;
  otherName: string;
  recentMessages?: ReportRecentMessage[];
  simulated?: boolean;
  compact?: boolean;
}

/**
 * Botón + modal global de Reportar (disponible en Taxi, Delivery y Mandados).
 * Envía el motivo obligatorio, detalle opcional y últimos mensajes al bot de Telegram Admin.
 */
export function ReportChatButton({
  service,
  refId,
  otherName,
  recentMessages = [],
  simulated = false,
  compact = false,
}: Props) {
  const user = useAppStore((s) => s.user);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>('');
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const close = () => {
    setOpen(false);
    setTimeout(() => {
      setReason('');
      setDetails('');
      setSent(false);
      setError('');
    }, 220);
  };

  const submit = async () => {
    if (!reason || sending) return;
    setSending(true);
    setError('');
    haptics.impact();
    try {
      const token = await auth.currentUser?.getIdToken().catch(() => null);
      const res = await fetch('/api/report', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          service,
          refId,
          reason,
          details: details.trim(),
          reporterName: user?.name || 'Usuario',
          reporterRole: user?.role || '',
          reporterPhone: user?.phone || '',
          otherName,
          recentMessages: recentMessages.slice(-8),
          simulated,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        haptics.error();
        setError(data?.error || 'No se pudo enviar el reporte. Intenta de nuevo.');
      } else {
        haptics.success();
        setSent(true);
      }
    } catch {
      haptics.error();
      setError('Sin conexión. Intenta nuevamente.');
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          haptics.selection();
          setOpen(true);
        }}
        aria-label="Reportar problema en este chat"
        title="Reportar"
        className={
          compact
            ? 'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-rose-500/35 bg-rose-500/12 text-rose-300 transition active:scale-90'
            : 'inline-flex shrink-0 items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/12 px-2.5 py-1.5 text-[11px] font-extrabold text-rose-300 transition active:scale-95'
        }
      >
        <Flag className="h-3.5 w-3.5 shrink-0" />
        {!compact && <span>Reportar</span>}
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <div
                onClick={close}
                className="fixed inset-0 z-[999] flex items-end justify-center bg-black/80 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:items-center"
              >
                <motion.div
                  onClick={(e) => e.stopPropagation()}
                  initial={{ y: 36, opacity: 0, scale: 0.97 }}
                  animate={{ y: 0, opacity: 1, scale: 1 }}
                  exit={{ y: 36, opacity: 0, scale: 0.97 }}
                  transition={{ type: 'spring', bounce: 0, duration: 0.28 }}
                  className="flex max-h-[86dvh] w-full max-w-[420px] flex-col overflow-hidden rounded-[28px] border border-white/12 bg-[#0E0F0D] text-white shadow-2xl"
                >
                  <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-4 py-3.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400">
                        <AlertTriangle className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-black text-white">Reportar problema</h3>
                        <p className="truncate text-[11px] text-white/55">
                          Se enviará el chat al equipo de soporte LlamaGO
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={close}
                      aria-label="Cerrar"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-white/70 active:scale-90"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
                    {sent ? (
                      <div className="space-y-3 py-6 text-center">
                        <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
                        <p className="text-base font-black text-white">Reporte enviado</p>
                        <p className="text-xs leading-relaxed text-white/65">
                          Nuestro equipo recibió tu reporte junto con los últimos mensajes de este chat y lo revisará de inmediato.
                        </p>
                        <button
                          type="button"
                          onClick={close}
                          className="mt-2 w-full rounded-2xl bg-gold-primary py-3 text-xs font-black text-[#070807] active:scale-[0.98]"
                        >
                          Entendido
                        </button>
                      </div>
                    ) : (
                      <>
                        <p className="text-xs font-bold text-white/75">
                          Elige el motivo (obligatorio):
                        </p>
                        <div className="grid grid-cols-1 gap-2">
                          {REPORT_REASONS.map((r) => {
                            const active = reason === r;
                            return (
                              <button
                                key={r}
                                type="button"
                                onClick={() => {
                                  haptics.selection();
                                  setReason(r);
                                }}
                                className={`w-full rounded-2xl border px-3.5 py-2.5 text-left text-xs font-bold transition active:scale-[0.98] ${
                                  active
                                    ? 'border-rose-400 bg-rose-500/20 text-white'
                                    : 'border-white/10 bg-white/[0.04] text-white/80'
                                }`}
                              >
                                {r}
                              </button>
                            );
                          })}
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-white/65">
                            Detalles adicionales (opcional)
                          </label>
                          <textarea
                            rows={2}
                            value={details}
                            onChange={(e) => setDetails(e.target.value.slice(0, 350))}
                            placeholder="Ej: La foto no coincide con la tienda o me pidió pagar extra..."
                            className="w-full resize-none rounded-2xl border border-white/12 bg-[#161714] px-3.5 py-2.5 text-xs text-white placeholder:text-white/35 focus:border-rose-400/70 focus:outline-none"
                          />
                        </div>

                        {error && (
                          <p className="rounded-xl bg-rose-500/15 px-3 py-2 text-xs text-rose-300">
                            {error}
                          </p>
                        )}

                        <button
                          type="button"
                          disabled={!reason || sending}
                          onClick={() => void submit()}
                          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-rose-500 px-4 py-3 text-xs font-black text-white transition active:scale-[0.98] disabled:opacity-40"
                        >
                          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Flag className="h-4 w-4" />}
                          <span>{sending ? 'Enviando reporte…' : 'Enviar reporte a soporte'}</span>
                        </button>
                      </>
                    )}
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}
