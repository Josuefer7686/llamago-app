'use client';

import type { ReactNode } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { CheckCircle2, AlertTriangle, BellRing, X } from 'lucide-react';
import { IosSpinner } from '@/components/shared/IosSpinner';

/* Tokens exactos de LlamaGO Negocios (extraídos de los mockups de Google Flow) */
export const GOLD = '#E5B84B';
export const GOLD_BRIGHT = '#F2CE72';
export const EMERALD = '#34D399';
export const CORAL = '#F87171';

export const IOS_SPRING = { type: 'spring' as const, damping: 28, stiffness: 360, mass: 0.9 };
export const IOS_SHEET_SPRING = { type: 'spring' as const, damping: 32, stiffness: 340 };
export const IOS_BOUNCY = { type: 'spring' as const, damping: 20, stiffness: 420 };

/* ───────────────────────── iOS Tactile Button ───────────────────────── */
interface IosButtonProps {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'gold' | 'ghost' | 'danger' | 'subtle';
  className?: string;
  type?: 'button' | 'submit';
  ariaLabel?: string;
  disabled?: boolean;
}

export function IosButton({
  children,
  onClick,
  variant = 'gold',
  className = '',
  type = 'button',
  ariaLabel,
  disabled = false,
}: IosButtonProps) {
  const styles = {
    gold: 'bg-gradient-to-b from-[#F2CE72] to-[#E0AF3E] text-[#0B0B0D] font-bold shadow-[0_6px_22px_rgba(229,184,75,0.28)] border border-[#F8DF95]/40 disabled:opacity-45',
    ghost: 'bg-[#16161A]/90 text-[#F5F5F5] font-semibold border border-white/12 disabled:opacity-45',
    danger: 'bg-[#F87171]/[0.08] text-[#F87171] font-semibold border border-[#F87171]/35 disabled:opacity-45',
    subtle: 'bg-[#141417] text-[#E5B84B] font-semibold border border-white/10 disabled:opacity-45',
  }[variant];

  return (
    <motion.button
      type={type}
      disabled={disabled}
      aria-label={ariaLabel}
      onClick={onClick}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={{ duration: 0.12, ease: [0.22, 1, 0.36, 1] }}
      className={`relative flex h-14 w-full select-none items-center justify-center gap-2 overflow-hidden rounded-[18px] px-5 text-[16px] tracking-[-0.01em] touch-manipulation ${styles} ${className}`}
    >
      {variant === 'gold' && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[45%] bg-gradient-to-b from-white/25 to-transparent"
        />
      )}
      <span className="relative z-10 flex items-center justify-center gap-2">{children}</span>
    </motion.button>
  );
}

/* ───────────────────────── iOS Spring Switch ───────────────────────── */
export function IosSwitch({
  checked,
  onChange,
  label,
  size = 'md',
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  size?: 'md' | 'lg';
}) {
  const isLg = size === 'lg';
  const trackW = isLg ? 68 : 52;
  const trackH = isLg ? 38 : 30;
  const thumb = isLg ? 30 : 24;
  const travel = trackW - thumb - 8;

  return (
    <motion.button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      whileTap={{ scale: 0.94 }}
      style={{ width: trackW, height: trackH }}
      className={`relative inline-flex shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors duration-250 touch-manipulation ${
        checked
          ? 'bg-[#34D399] shadow-[0_0_20px_rgba(52,211,153,0.42)]'
          : 'bg-[#2B2B31] border border-white/10'
      }`}
    >
      {checked && isLg && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-full ring-2 ring-[#34D399]/35"
        />
      )}
      <motion.span
        animate={{ x: checked ? travel : 0 }}
        transition={IOS_BOUNCY}
        style={{ width: thumb, height: thumb }}
        className="block rounded-full bg-white shadow-[0_2px_8px_rgba(0,0,0,0.35)]"
      />
    </motion.button>
  );
}

/* ───────────────────────── iOS Loading HUD (estilo Apple) ───────────────────────── */
export function IosLoadingHud({ message }: { message: string | null }) {
  return (
    <AnimatePresence>
      {message && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="pointer-events-auto absolute inset-0 z-[90] flex items-center justify-center bg-black/45 backdrop-blur-[6px]"
          aria-live="polite"
        >
          <motion.div
            initial={{ scale: 0.86, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            transition={IOS_SPRING}
            className="flex min-w-[168px] max-w-[240px] flex-col items-center gap-3.5 rounded-[26px] border border-white/14 bg-[#18181D]/88 px-7 py-6 text-center shadow-[0_20px_60px_rgba(0,0,0,0.65)] backdrop-blur-2xl"
          >
            <IosSpinner size="lg" color={GOLD_BRIGHT} />
            <p className="text-[14px] font-semibold tracking-[-0.01em] text-white/95">{message}</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ───────────────────────── iOS Dynamic Island Toast ───────────────────────── */
export interface IosToastData {
  id: number;
  title: string;
  subtitle?: string;
  tone?: 'gold' | 'emerald' | 'coral';
}

export function IosToast({
  toast,
  onClose,
}: {
  toast: IosToastData | null;
  onClose: () => void;
}) {
  const tone = toast?.tone || 'emerald';
  const iconCls =
    tone === 'emerald'
      ? 'bg-[#34D399]/18 text-[#34D399] border-[#34D399]/35'
      : tone === 'coral'
      ? 'bg-[#F87171]/18 text-[#F87171] border-[#F87171]/35'
      : 'bg-[#E5B84B]/18 text-[#F2CE72] border-[#E5B84B]/35';
  const ringCls =
    tone === 'emerald'
      ? 'border-[#34D399]/35 shadow-[0_14px_38px_rgba(0,0,0,0.75),0_0_24px_rgba(52,211,153,0.12)]'
      : tone === 'coral'
      ? 'border-[#F87171]/35 shadow-[0_14px_38px_rgba(0,0,0,0.75)]'
      : 'border-[#E5B84B]/40 shadow-[0_14px_38px_rgba(0,0,0,0.75),0_0_24px_rgba(229,184,75,0.16)]';

  return (
    <AnimatePresence>
      {toast && (
        <div className="pointer-events-none absolute inset-x-0 top-3 z-[95] flex justify-center px-3.5 pt-[env(safe-area-inset-top,0px)]">
          <motion.div
            key={toast.id}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.7, bottom: 0.08 }}
            onDragEnd={(_, info) => {
              if (info.offset.y < -26) onClose();
            }}
            initial={{ y: -76, opacity: 0, scale: 0.86 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -72, opacity: 0, scale: 0.9 }}
            transition={{ type: 'spring', damping: 24, stiffness: 390 }}
            onClick={onClose}
            className={`pointer-events-auto flex w-full max-w-[388px] cursor-pointer items-center gap-3 rounded-[26px] border bg-[#121216]/[0.98] px-3.5 py-3 text-white backdrop-blur-2xl ${ringCls}`}
          >
            <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-[14px] border ${iconCls}`}>
              {tone === 'emerald' ? (
                <CheckCircle2 className="h-5 w-5" />
              ) : tone === 'coral' ? (
                <AlertTriangle className="h-5 w-5" />
              ) : (
                <BellRing className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-bold tracking-[-0.01em] text-white">{toast.title}</p>
              {toast.subtitle && (
                <p className="truncate text-[12.5px] font-medium text-white/65">{toast.subtitle}</p>
              )}
            </div>
            <span className="h-6 w-px bg-white/10" aria-hidden />
            <span className="text-[11px] font-semibold text-white/45">ahora</span>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ───────────────────────── iOS Action Sheet / Modal ───────────────────────── */
export function IosSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}) {
  return (
    <AnimatePresence>
      {open && (
        <div className="absolute inset-0 z-[85] flex items-end justify-center">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/68 backdrop-blur-[8px]"
          />
          <motion.div
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.05, bottom: 0.6 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 90 || info.velocity.y > 420) onClose();
            }}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={IOS_SHEET_SPRING}
            className="relative z-10 w-full max-w-[430px] rounded-t-[32px] border border-white/12 bg-[#16161B]/96 px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 text-white shadow-[0_-18px_60px_rgba(0,0,0,0.7)] backdrop-blur-2xl"
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-white/22" />
            {title && (
              <div className="mb-4 flex items-center justify-between border-b border-white/8 pb-3">
                <h3 className="text-[17px] font-bold tracking-[-0.02em] text-white">{title}</h3>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.88 }}
                  onClick={onClose}
                  aria-label="Cerrar"
                  className="grid h-8 w-8 place-items-center rounded-full bg-white/10 text-white/75"
                >
                  <X className="h-4 w-4" />
                </motion.button>
              </div>
            )}
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ───────────────────────── Mapa oscuro minimalista SVG ───────────────────────── */
export function DarkMiniMap({ className = '' }: { className?: string }) {
  return (
    <div className={`relative overflow-hidden rounded-[16px] border border-white/10 bg-[#1B1E23] ${className}`}>
      <svg viewBox="0 0 360 120" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden>
        <rect width="360" height="120" fill="#181C21" />
        {/* Manzanas / zonas verdes oscuras */}
        <path d="M22 14 L88 20 L80 62 L18 54 Z" fill="#1F2825" />
        <path d="M260 18 L345 10 L350 74 L272 68 Z" fill="#1F2825" />
        <path d="M128 72 L212 66 L220 112 L118 116 Z" fill="#1D232A" />
        <path d="M276 80 L348 82 L352 118 L280 118 Z" fill="#1F252C" />
        {/* Calles */}
        <path d="M-10 38 Q90 30 180 56 T370 36" fill="none" stroke="#2D323A" strokeWidth="8" />
        <path d="M18 122 L112 -8" fill="none" stroke="#2C3139" strokeWidth="7" />
        <path d="M238 -6 L262 126" fill="none" stroke="#2C3139" strokeWidth="6" />
        <path d="M-10 92 Q120 74 220 82 T370 72" fill="none" stroke="#2A2F37" strokeWidth="5" />
        <circle cx="96" cy="84" r="11" fill="none" stroke="#2D323A" strokeWidth="5" />
        {/* Ruta dorada hacia el local */}
        <path
          d="M52 94 L118 82 L176 62"
          fill="none"
          stroke={GOLD}
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeOpacity="0.85"
        />
      </svg>

      {/* Pin dorado pulsante */}
      <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-2/3">
        <motion.span
          animate={{ scale: [0.85, 1.85], opacity: [0.55, 0] }}
          transition={{ duration: 2.1, repeat: Infinity, ease: 'easeOut' }}
          className="absolute inset-0 rounded-full bg-[#E5B84B]/45"
        />
        <div className="relative flex h-9 w-9 items-center justify-center rounded-full bg-[#E5B84B] text-[#0B0B0D] shadow-[0_6px_18px_rgba(229,184,75,0.45)]">
          <div className="h-3 w-3 rounded-full bg-[#0B0B0D]" />
          <span
            aria-hidden
            className="absolute -bottom-1.5 h-3 w-3 rotate-45 rounded-[2px] bg-[#E5B84B]"
          />
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── Clases compartidas para inputs iOS ───────────────────────── */
export const iosInputCls =
  'h-[54px] w-full rounded-[16px] border border-white/10 bg-[#141418] px-4 text-[16px] text-[#F5F5F5] placeholder:text-[#7E7E85] outline-none transition-colors duration-200 focus:border-[#E5B84B]/70 focus:bg-[#17171C]';

export const iosLabelCls = 'mb-2 block text-[14px] font-medium text-[#D0D0D6]';

/* ───────────────────────── Logotipo oficial LlamaGO (no navideño) ───────────────────────── */
export function OfficialLlamaLogo({
  size = 54,
  rounded = 'rounded-[16px]',
  className = '',
}: {
  size?: number;
  rounded?: string;
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/logo.png"
      alt="LlamaGO"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={`shrink-0 object-cover shadow-[0_8px_24px_rgba(229,184,75,0.22)] ${rounded} ${className}`}
    />
  );
}
