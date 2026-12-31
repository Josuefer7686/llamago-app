'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, RefreshCw, X } from 'lucide-react';
import { haptics } from '@/utils/haptics';

interface Props {
  open: boolean;
  title?: string;
  subtitle?: string;
  onCapture: (jpegDataUrl: string) => void;
  onClose: () => void;
}

/**
 * Cámara en vivo DENTRO de la app (sin abrir la app externa de cámara del teléfono).
 * Optimizada para teléfonos de poca RAM: resolución máxima 960x720, compresión JPEG (~50-85 KB)
 * y liberación inmediata de tracks de video al capturar o cerrar.
 */
const TRANSPARENT_POSTER =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

export function InAppCameraModal({
  open,
  title = 'Foto en vivo del lugar',
  subtitle = 'Toma una foto real de la tienda, puesto o fila para iniciar el reloj de espera.',
  onCapture,
  onClose,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');

  const stopTracks = () => {
    const s = streamRef.current;
    if (s) {
      s.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    if (!open) {
      stopTracks();
      return;
    }

    let cancelled = false;

    const start = async () => {
      setError('');
      setReady(false);

      // En HTTP local (ej. LlamaGO Dev por Wi-Fi 192.168.x.x), Android WebView deshabilita navigator.mediaDevices.
      // Usamos automáticamente el plugin nativo @capacitor/camera (que pide permiso nativo y comprime a 880px).
      if (!navigator.mediaDevices?.getUserMedia) {
        const cap = (window as unknown as {
          Capacitor?: {
            isNativePlatform?: () => boolean;
            Plugins?: {
              Camera?: {
                getPhoto: (opts: Record<string, unknown>) => Promise<{ base64String?: string; dataUrl?: string }>;
              };
            };
          };
        }).Capacitor;

        if (cap?.isNativePlatform?.() && cap.Plugins?.Camera) {
          try {
            const photo = await cap.Plugins.Camera.getPhoto({
              source: 'CAMERA',
              resultType: 'base64',
              quality: 72,
              width: 880,
              allowEditing: false,
              saveToGallery: false,
            });
            if (cancelled) return;
            const b64 = photo?.base64String;
            if (b64) {
              onCapture(`data:image/jpeg;base64,${b64}`);
              return;
            }
          } catch {
            if (!cancelled) onClose();
            return;
          }
        }

        if (!cancelled) setError('Este dispositivo no permite cámara integrada en modo HTTP.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: facing },
            width: { ideal: 960, max: 1280 },
            height: { ideal: 720, max: 960 },
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
          if (!cancelled) setReady(true);
        }
      } catch {
        if (!cancelled) {
          setError('No pudimos abrir la cámara. Verifica el permiso de cámara de LlamaGO.');
        }
      }
    };

    void start();
    return () => {
      cancelled = true;
      stopTracks();
    };
  }, [open, facing]);

  const handleShot = () => {
    const v = videoRef.current;
    if (!v || !ready || v.videoWidth === 0) return;
    haptics.heavy();

    const maxSide = 880;
    const scale = Math.min(1, maxSide / Math.max(v.videoWidth, v.videoHeight));
    const w = Math.max(1, Math.round(v.videoWidth * scale));
    const h = Math.max(1, Math.round(v.videoHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(v, 0, 0, w, h);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    // Liberar memoria del canvas y cámara al instante
    canvas.width = 0;
    canvas.height = 0;
    stopTracks();
    setReady(false);
    onCapture(dataUrl);
  };

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-[999] flex flex-col bg-black text-white">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 bg-black/80 px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3 backdrop-blur-md">
        <div className="min-w-0">
          <p className="truncate text-sm font-black text-white">{title}</p>
          <p className="truncate text-[11px] text-white/65">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            stopTracks();
            setReady(false);
            onClose();
          }}
          aria-label="Cerrar cámara"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white active:scale-90"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Visor en vivo (sin icono gris de video HTML) */}
      <div className="relative min-h-0 flex-1 overflow-hidden bg-black flex items-center justify-center">
        {error ? (
          <div className="mx-6 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-5 text-center space-y-2">
            <p className="text-sm font-bold text-rose-200">{error}</p>
            <button
              type="button"
              onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))}
              className="rounded-xl bg-white/15 px-4 py-2 text-xs font-bold text-white"
            >
              Reintentar
            </button>
          </div>
        ) : (
          <>
            {!ready && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black text-white/75">
                <span className="h-8 w-8 animate-spin rounded-full border-2 border-gold-primary border-t-transparent" />
                <p className="text-xs font-semibold">Abriendo cámara…</p>
              </div>
            )}
            <video
              ref={videoRef}
              poster={TRANSPARENT_POSTER}
              playsInline
              muted
              autoPlay
              controls={false}
              disablePictureInPicture
              className={`h-full w-full object-cover transition-opacity duration-200 ${ready ? 'opacity-100' : 'opacity-0'}`}
            />
          </>
        )}
      </div>

      {/* Controles inferiores */}
      <div className="flex shrink-0 items-center justify-around bg-black/90 px-6 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => {
            haptics.selection();
            setFacing((f) => (f === 'environment' ? 'user' : 'environment'));
          }}
          aria-label="Cambiar cámara"
          className="flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white active:scale-90"
        >
          <RefreshCw className="h-5 w-5" />
        </button>

        <button
          type="button"
          disabled={!ready}
          onClick={handleShot}
          aria-label="Tomar foto"
          className="flex h-[72px] w-[72px] items-center justify-center rounded-full border-4 border-white bg-gold-primary text-[#070807] shadow-2xl transition active:scale-90 disabled:opacity-40"
        >
          <Camera className="h-7 w-7" />
        </button>

        <div className="w-12" />
      </div>
    </div>,
    document.body
  );
}
