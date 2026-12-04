'use client';

import { useState, type ReactNode } from 'react';
import { Eye, EyeOff, ImagePlus, Loader2 } from 'lucide-react';
import { compressToLimit } from '@/lib/imageUtils';
import type { Restaurant, MenuItem } from '@/lib/delivery';

/** Lo que el portal sabe del negocio (el documento del restaurante + sus datos de registro). */
export type PortalRestaurant = Restaurant & {
  status?: 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED';
  businessType?: string; businessLabel?: string; rejectReason?: string; ownerName?: string;
  photoStates?: { cover?: string; logo?: string };
};
export type PortalItem = MenuItem & { photoState?: string };

export class AuthError extends Error {}

/** Llamada al servidor del portal. Si la sesión venció, lanza AuthError. */
export async function portalApi(path: string, body?: unknown): Promise<any> {
  const r = await fetch(path, {
    method: body ? 'POST' : 'GET', cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401 && path !== '/api/restaurant/auth') throw new AuthError();
  const j = await r.json().catch(() => ({ ok: false, error: 'No pudimos conectar. Revisa tu internet.' }));
  return j;
}

export const inputCls = 'h-14 w-full rounded-2xl border border-white/12 bg-surface-2 px-4 text-[17px] text-white placeholder:text-white/35 focus:border-gold-primary/70 focus:outline-none';
export const labelCls = 'mb-2 block text-[15px] font-semibold text-white';

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className={labelCls}>{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-sm text-text-secondary">{hint}</span>}
    </label>
  );
}

export function BigButton({ children, onClick, disabled, busy, tone = 'gold', type = 'button' }: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; busy?: boolean; tone?: 'gold' | 'ghost' | 'danger'; type?: 'button' | 'submit';
}) {
  const tones = {
    gold: 'bg-gold-primary text-black active:scale-[0.98] disabled:bg-white/15 disabled:text-white/40',
    ghost: 'border border-white/15 bg-white/[0.04] text-white active:scale-[0.98] disabled:opacity-40',
    danger: 'border border-rose-400/30 bg-rose-400/10 text-rose-200 active:scale-[0.98] disabled:opacity-40',
  };
  return (
    <button type={type} onClick={onClick} disabled={disabled || busy}
      className={`flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-[17px] font-bold transition-transform ${tones[tone]}`}>
      {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${on ? 'bg-emerald-500' : 'bg-white/20'}`}>
      <span className={`absolute top-1 h-6 w-6 rounded-full bg-white transition-all ${on ? 'left-[30px]' : 'left-1'}`} />
    </button>
  );
}

/** Campo de contraseña con botón para mostrarla u ocultarla. */
export function PasswordInput({ value, onChange, autoComplete, placeholder }: { value: string; onChange: (v: string) => void; autoComplete?: string; placeholder?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input className={`${inputCls} pr-28`} type={show ? 'text' : 'password'} value={value} placeholder={placeholder} autoComplete={autoComplete}
        autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(e) => onChange(e.target.value)} />
      <button type="button" onClick={() => setShow((s) => !s)} aria-pressed={show}
        className="absolute right-2 top-1/2 flex h-10 -translate-y-1/2 items-center gap-1.5 rounded-xl px-3 text-[15px] font-bold text-gold-light active:scale-95">
        {show ? <EyeOff className="h-5 w-5" aria-hidden /> : <Eye className="h-5 w-5" aria-hidden />}
        {show ? 'Ocultar' : 'Mostrar'}
      </button>
    </div>
  );
}

export function ErrorNote({ text }: { text: string }) {
  return text ? <p role="alert" className="rounded-xl border border-rose-400/25 bg-rose-400/10 px-4 py-3 text-[15px] text-rose-200">{text}</p> : null;
}

/**
 * Foto con un toque: abre la cámara o la galería, la reduce en el teléfono y devuelve el dato.
 * `shape` solo cambia cómo se ve el recuadro.
 */
export function PhotoPicker({ value, onPick, title, hint, shape = 'wide', maxSide = 1100, maxBytes = 200_000, busyExternal }: {
  value?: string; onPick: (dataUrl: string) => void | Promise<void>; title: string; hint?: string;
  shape?: 'wide' | 'square'; maxSide?: number; maxBytes?: number; busyExternal?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pick = async (f?: File) => {
    if (!f) return;
    setBusy(true); setErr('');
    try { await onPick(await compressToLimit(f, maxSide, maxBytes)); } catch { setErr('No se pudo usar esa foto. Prueba con otra.'); }
    setBusy(false);
  };
  const working = busy || busyExternal;
  return (
    <div>
      <span className={labelCls}>{title}</span>
      <label className={`relative flex cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed ${value ? 'border-white/10' : 'border-gold-primary/40'} bg-surface-2 active:scale-[0.99] ${shape === 'wide' ? 'h-48' : 'aspect-square w-full max-w-[220px]'}`}>
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="flex flex-col items-center gap-2 px-4 text-center text-[15px] text-gold-light">
            <ImagePlus className="h-9 w-9" aria-hidden /> Toca para subir una foto
          </span>
        )}
        {working && <span className="absolute inset-0 grid place-items-center bg-black/60"><Loader2 className="h-8 w-8 animate-spin text-gold-primary" aria-label="Subiendo" /></span>}
        <input type="file" accept="image/*" className="sr-only" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
      </label>
      {value && <span className="mt-2 block text-sm font-semibold text-gold-light">Toca la foto para cambiarla</span>}
      {hint && <span className="mt-1.5 block text-sm text-text-secondary">{hint}</span>}
      {err && <p role="alert" className="mt-1.5 text-sm text-rose-300">{err}</p>}
    </div>
  );
}

export const fmtBs = (n: number) => `Bs ${Number.isInteger(n) ? n : n.toFixed(2).replace('.', ',')}`;
