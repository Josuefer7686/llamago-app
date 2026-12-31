'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Minus, Plus, RotateCcw, X } from 'lucide-react';
import { haptics } from '@/utils/haptics';

interface Props {
  src: string | null;
  title?: string;
  onClose: () => void;
}

/**
 * Visor de imágenes fullscreen estilo iOS con zoom táctil (pinch-to-zoom, doble toque, botones +/-)
 * y arrastre cuando está ampliada. Portalizado en z-[999].
 */
export function ImageZoomModal({ src, title = 'Vista previa', onClose }: Props) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [gesturing, setGesturing] = useState(false);
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const pinchRef = useRef<{ dist: number; startScale: number } | null>(null);
  const lastTapRef = useRef(0);

  useEffect(() => {
    if (!src) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [src, onClose]);

  if (!src || typeof document === 'undefined') return null;

  const clampScale = (s: number) => Math.min(4, Math.max(1, Math.round(s * 100) / 100));

  const setZoom = (next: number) => {
    const s = clampScale(next);
    setScale(s);
    if (s <= 1) setOffset({ x: 0, y: 0 });
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchRef.current = { dist: Math.hypot(dx, dy), startScale: scale };
      dragRef.current = null;
      setGesturing(true);
      return;
    }
    if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        haptics.selection();
        setZoom(scale > 1.2 ? 1 : 2.3);
        lastTapRef.current = 0;
        return;
      }
      lastTapRef.current = now;
      if (scale > 1) {
        setGesturing(true);
        dragRef.current = {
          x: e.touches[0].clientX,
          y: e.touches[0].clientY,
          ox: offset.x,
          oy: offset.y,
        };
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      if (pinchRef.current.dist > 0) {
        setZoom((pinchRef.current.startScale * dist) / pinchRef.current.dist);
      }
      return;
    }
    if (e.touches.length === 1 && dragRef.current && scale > 1) {
      const dx = e.touches[0].clientX - dragRef.current.x;
      const dy = e.touches[0].clientY - dragRef.current.y;
      setOffset({ x: dragRef.current.ox + dx, y: dragRef.current.oy + dy });
    }
  };

  const handleTouchEnd = () => {
    pinchRef.current = null;
    dragRef.current = null;
    setGesturing(false);
  };

  const handleDownload = async () => {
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
      a.download = `llamago-imagen-${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (href.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(href), 2000);
    } catch {
      window.open(src, '_blank', 'noopener,noreferrer');
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[999] flex flex-col bg-black/95 text-white backdrop-blur-xl"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 bg-black/70 px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3">
        <p className="truncate text-sm font-extrabold text-white">{title}</p>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => void handleDownload()}
            aria-label="Descargar imagen"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/12 text-white active:scale-90"
          >
            <Download className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              haptics.selection();
              onClose();
            }}
            aria-label="Cerrar imagen"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white active:scale-90"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Lienzo interactivo con pellizco + doble toque + arrastre */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onDoubleClick={() => setZoom(scale > 1.2 ? 1 : 2.3)}
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden touch-none select-none p-3"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={title}
          draggable={false}
          style={{
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
            transition: gesturing ? 'none' : 'transform 160ms ease-out',
          }}
          className="max-h-full max-w-full rounded-2xl object-contain"
        />
      </div>

      {/* Barra de controles de zoom */}
      <div className="flex shrink-0 items-center justify-center gap-3 bg-black/75 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => {
            haptics.selection();
            setZoom(scale - 0.5);
          }}
          disabled={scale <= 1}
          aria-label="Alejar"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white disabled:opacity-35 active:scale-90"
        >
          <Minus className="h-4 w-4" />
        </button>
        <span className="min-w-[54px] text-center text-xs font-black tabular-nums text-gold-primary">
          {Math.round(scale * 100)}%
        </span>
        <button
          type="button"
          onClick={() => {
            haptics.selection();
            setZoom(scale + 0.5);
          }}
          disabled={scale >= 4}
          aria-label="Acercar"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white disabled:opacity-35 active:scale-90"
        >
          <Plus className="h-4 w-4" />
        </button>
        {scale > 1 && (
          <button
            type="button"
            onClick={() => {
              haptics.selection();
              setZoom(1);
            }}
            aria-label="Restablecer zoom"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white/80 active:scale-90"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>,
    document.body
  );
}
