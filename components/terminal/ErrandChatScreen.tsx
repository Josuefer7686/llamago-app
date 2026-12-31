'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  Phone,
  PhoneOff,
  Send,
  ZoomIn,
} from 'lucide-react';
import { haptics } from '@/utils/haptics';
import { compressToLimit } from '@/lib/imageUtils';
import { ReportChatButton } from '@/components/shared/ReportChatButton';
import { ImageZoomModal } from '@/components/shared/ImageZoomModal';
import type { ErrandChatMsg } from '@/store/useDevErrandStore';

interface Props {
  errandId: string;
  otherName: string;
  otherPhone?: string;
  subtitle?: string;
  myRole: 'PASSENGER' | 'DRIVER';
  messages: ErrandChatMsg[];
  simulated?: boolean;
  onSend: (text: string) => void | Promise<void>;
  onSendReceipt?: (jpegDataUrl: string) => void | Promise<void>;
  onBack: () => void;
}

const QUICK_CHIPS = {
  PASSENGER: ['Ya envié el comprobante 🧾', '¿Cuánto salió?', 'Te espero afuera'],
  DRIVER: ['Ya llegué a la tienda', 'Ya compré todo, voy saliendo', 'Estoy afuera'],
} as const;

/**
 * Pantalla 05 — Chat dedicado del Mandado (dentro de la pestaña Mensajes):
 * - Header oscuro frosted glass con avatar, botón 📞 Llamar y botón rojo 🚩 Reportar -> Telegram Admin
 * - Burbuja de QR personal del conductor con botón "Descargar QR"
 * - Todas las imágenes (QR, comprobantes, foto en vivo) son tocables para abrir visor fullscreen con zoom
 * - Botón real 📎 para subir comprobante de pago comprimido directo al chat
 */
export function ErrandChatScreen({
  errandId,
  otherName,
  otherPhone,
  subtitle = 'Mandado activo',
  myRole,
  messages,
  simulated = false,
  onSend,
  onSendReceipt,
  onBack,
}: Props) {
  const [text, setText] = useState('');
  const [uploading, setUploading] = useState(false);
  const [downloadedId, setDownloadedId] = useState<string | null>(null);
  const [zoomImage, setZoomImage] = useState<{ src: string; title: string } | null>(null);
  const [callStage, setCallStage] = useState<'idle' | 'dialing' | 'connected'>('idle');
  const [callMuted, setCallMuted] = useState(false);
  const [callElapsedSec, setCallElapsedSec] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const MAX_CALL_SEC = 600; // 10 minutos máximo

  const scrollToEnd = () => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  };

  useEffect(() => {
    scrollToEnd();
  }, [messages.length]);

  useEffect(() => {
    if (callStage === 'idle') return;
    if (callStage === 'dialing') {
      // Mientras marca, espera respuesta (en prueba Dev contesta tras 3 s para probar cronómetro)
      if (!simulated) return;
      const t = window.setTimeout(() => {
        haptics.success();
        setCallStage('connected');
      }, 3000);
      return () => window.clearTimeout(t);
    }
    const iv = window.setInterval(() => {
      setCallElapsedSec((prev) => {
        const next = prev + 1;
        if (next >= MAX_CALL_SEC) {
          haptics.notification();
          setCallStage('idle');
          void onSend('📞 Llamada finalizada · duró 10 min');
          return 0;
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(iv);
  }, [callStage, simulated, onSend]);

  const initials =
    otherName
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join('') || 'LG';

  const submit = async (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    setText('');
    haptics.selection();
    await onSend(clean);
  };

  const handleCall = () => {
    haptics.impact();
    if (otherPhone && !simulated) {
      void onSend('📞 Llamada iniciada');
      window.location.href = `tel:${otherPhone}`;
      return;
    }
    setCallElapsedSec(0);
    setCallMuted(false);
    setCallStage('dialing');
  };

  const handleHangUp = () => {
    haptics.impact();
    const stage = callStage;
    const secs = callElapsedSec;
    setCallStage('idle');
    setCallElapsedSec(0);
    if (stage === 'connected') {
      const m = Math.floor(secs / 60);
      const s = secs % 60;
      const dur = m === 0 ? `${Math.max(1, s)} s` : s === 0 ? `${m} min` : `${m} min ${s} s`;
      void onSend(`📞 Llamada finalizada · duró ${dur}`);
    } else if (stage === 'dialing') {
      void onSend('📞 Llamada sin respuesta');
    }
  };

  const handlePickReceipt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onSendReceipt) return;
    setUploading(true);
    haptics.impact();
    try {
      const compressed = await compressToLimit(file, 960, 240_000);
      await onSendReceipt(compressed);
      haptics.success();
    } catch {
      haptics.error();
    } finally {
      setUploading(false);
    }
  };

  const handleDownloadQr = async (msgId: string, src: string) => {
    haptics.selection();
    try {
      let href = src;
      if (!src.startsWith('data:')) {
        const res = await fetch(src);
        const blob = await res.blob();
        href = URL.createObjectURL(blob);
      }
      const a = document.createElement('a');
      a.href = href;
      a.download = `llamago-qr-${errandId}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (href.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(href), 2000);
      setDownloadedId(msgId);
      setTimeout(() => setDownloadedId(null), 2500);
    } catch {
      window.open(src, '_blank', 'noopener,noreferrer');
    }
  };

  const fmtCall = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <div className="flex h-full w-full flex-col bg-[#070807] text-white">
      {/* Header frosted glass estilo iOS */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[#11120F]/95 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 backdrop-blur-xl">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              haptics.selection();
              onBack();
            }}
            aria-label="Volver"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-white active:scale-90"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-gold-primary/45 bg-gradient-to-br from-[#2B2410] to-[#141511] text-xs font-black text-gold-primary">
            {initials}
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-[13.5px] font-extrabold text-white">{otherName}</h2>
            <p className="truncate text-[10.5px] font-medium text-white/55">{subtitle}</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={handleCall}
            aria-label={`Llamar a ${otherName}`}
            title="Llamar"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-emerald-400/40 bg-emerald-500/15 text-emerald-300 transition active:scale-90"
          >
            <Phone className="h-4 w-4" />
          </button>
          <ReportChatButton
            service="MANDADO"
            refId={errandId}
            otherName={otherName}
            simulated={simulated}
            compact
            recentMessages={messages.slice(-8).map((m) => ({
              sender: m.senderName,
              text: m.text,
              hasImage: Boolean(m.imageData),
            }))}
          />
        </div>
      </header>

      {/* Conversación */}
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3.5 py-4">
        {messages.map((m) => {
          const isMine = m.senderRole === myRole;
          const isSystem = m.senderRole === 'SYSTEM';
          const isQr = m.msgType === 'QR';
          const isReceipt = m.msgType === 'RECEIPT';

          if (isSystem) {
            return (
              <div key={m.id} className="flex justify-center">
                <span className="max-w-[90%] rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-center text-[11px] text-white/70">
                  {m.text}
                </span>
              </div>
            );
          }

          return (
            <div key={m.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
              <div
                className={`max-w-[85%] overflow-hidden rounded-2xl ${
                  m.imageData ? 'p-2' : 'px-3.5 py-2.5'
                } ${
                  isMine
                    ? 'rounded-br-md bg-gold-primary text-[#070807]'
                    : 'rounded-bl-md border border-white/10 bg-[#181915] text-white'
                }`}
              >
                {m.imageData && (
                  <button
                    type="button"
                    onClick={() => {
                      haptics.selection();
                      setZoomImage({
                        src: m.imageData!,
                        title: isQr
                          ? 'QR personal del conductor'
                          : isReceipt
                          ? 'Comprobante de pago'
                          : 'Foto en vivo verificada',
                      });
                    }}
                    className={`group relative block w-full overflow-hidden rounded-xl ${isQr ? 'bg-white p-2' : 'bg-black'}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={m.imageData}
                      alt={isQr ? 'QR personal del conductor' : isReceipt ? 'Comprobante de pago' : 'Foto en vivo verificada'}
                      onLoad={scrollToEnd}
                      className={isQr ? 'mx-auto max-h-52 w-auto object-contain' : 'max-h-44 w-full object-cover'}
                    />
                    <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm">
                      <ZoomIn className="h-3 w-3 text-gold-primary" /> Ampliar
                    </span>
                  </button>
                )}

                <div className={m.imageData ? 'mt-2 flex items-start justify-between gap-2 px-1' : ''}>
                  <div className="min-w-0 flex-1">
                    <p className={`break-words text-[13px] leading-snug ${isMine ? 'font-bold text-[#070807]' : 'font-medium text-white'}`}>
                      {m.text}
                    </p>
                    {m.imageData && !isQr && (
                      <p className={`mt-0.5 text-[10.5px] font-semibold ${isMine ? 'text-[#070807]/75' : 'text-white/60'}`}>
                        {isReceipt ? `comprobante enviado · ${m.time}` : `foto en vivo verificada · ${m.time}`}
                      </p>
                    )}
                  </div>
                  {m.imageData && !isQr && (
                    <CheckCircle2 className={`mt-0.5 h-4 w-4 shrink-0 ${isMine ? 'text-[#070807]' : 'text-emerald-400'}`} />
                  )}
                </div>

                {/* Botón descargable real en mensajes de QR */}
                {isQr && m.imageData && (
                  <button
                    type="button"
                    onClick={() => void handleDownloadQr(m.id, m.imageData!)}
                    className={`mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-black transition active:scale-[0.98] ${
                      isMine
                        ? 'bg-[#070807] text-gold-primary'
                        : 'bg-gold-primary text-[#070807]'
                    }`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{downloadedId === m.id ? 'QR descargado ✓' : 'Descargar QR'}</span>
                  </button>
                )}
              </div>
              {(!m.imageData || isQr) && (
                <span className="mt-1 px-1 text-[10px] text-white/45">{m.time}</span>
              )}
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {/* Chips rápidos + compositor iOS con botón real 📎 de comprobante */}
      <div className="shrink-0 border-t border-white/10 bg-[#11120F]/95 px-3.5 pt-2.5 pb-[max(0.85rem,env(safe-area-inset-bottom))] backdrop-blur-xl">
        <div className="mb-2 flex gap-2 overflow-x-auto pb-0.5 no-scrollbar">
          {QUICK_CHIPS[myRole].map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => void submit(chip)}
              className="shrink-0 rounded-full border border-white/12 bg-white/[0.06] px-3 py-1.5 text-[12px] font-semibold text-white/90 transition active:scale-95"
            >
              {chip}
            </button>
          ))}
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handlePickReceipt(e)}
          className="hidden"
        />

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit(text);
          }}
          className="flex items-center gap-2"
        >
          {onSendReceipt && (
            <button
              type="button"
              disabled={uploading}
              onClick={() => {
                haptics.selection();
                fileRef.current?.click();
              }}
              aria-label="Subir comprobante de pago"
              title="Subir comprobante"
              className="flex h-11 shrink-0 items-center gap-1 rounded-full border border-gold-primary/40 bg-gold-primary/12 px-3 text-xs font-extrabold text-gold-primary transition active:scale-95 disabled:opacity-50"
            >
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
              <span className="hidden xs:inline">Comprobante</span>
            </button>
          )}
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 300))}
            placeholder="Escribe o sube comprobante…"
            className="h-11 min-w-0 flex-1 rounded-full border border-white/12 bg-[#181915] px-4 text-[15px] text-white placeholder:text-white/40 focus:border-gold-primary/60 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            aria-label="Enviar mensaje"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gold-primary text-[#070807] transition active:scale-90 disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>

      {/* Visor de zoom para todas las imágenes del chat */}
      <ImageZoomModal
        src={zoomImage?.src ?? null}
        title={zoomImage?.title}
        onClose={() => setZoomImage(null)}
      />

      {/* Isla / Modal de llamada en Mandado: Marcando -> En llamada con cuenta regresiva 10:00 -> 00:00 */}
      {callStage !== 'idle' &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[999] flex items-center justify-center bg-black/85 p-5 backdrop-blur-xl">
            <div className="w-full max-w-xs rounded-[32px] border border-white/15 bg-[#11120F] p-6 text-center text-white shadow-2xl space-y-5">
              <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border-2 border-emerald-400/60 bg-emerald-500/15 text-xl font-black text-emerald-300 animate-pulse">
                {initials}
              </div>
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-400">
                  {callStage === 'dialing' ? 'Marcando… esperando respuesta' : 'En llamada · máx. 10 min'}
                </p>
                <h3 className="mt-1 text-lg font-black text-white">{otherName}</h3>
                <p className="mt-1 font-mono text-base font-black tabular-nums text-gold-primary">
                  {callStage === 'dialing'
                    ? '10:00'
                    : fmtCall(Math.max(0, MAX_CALL_SEC - callElapsedSec))}
                </p>
                <p className="mt-0.5 text-[10.5px] text-white/50">
                  {callStage === 'dialing'
                    ? 'Al terminar quedará registrado en el chat'
                    : 'Cuenta regresiva hasta finalizar llamada'}
                </p>
              </div>
              <div className="flex items-center justify-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    haptics.selection();
                    setCallMuted((m) => !m);
                  }}
                  aria-label={callMuted ? 'Activar micrófono' : 'Silenciar'}
                  className={`flex h-14 w-14 items-center justify-center rounded-full border transition active:scale-90 ${
                    callMuted
                      ? 'border-gold-primary bg-gold-primary text-[#070807]'
                      : 'border-white/15 bg-white/10 text-white'
                  }`}
                >
                  {callMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                </button>
                <button
                  type="button"
                  onClick={handleHangUp}
                  aria-label="Colgar llamada"
                  className="flex h-14 w-14 items-center justify-center rounded-full bg-rose-500 text-white shadow-lg shadow-rose-500/40 transition active:scale-90"
                >
                  <PhoneOff className="h-6 w-6" />
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
