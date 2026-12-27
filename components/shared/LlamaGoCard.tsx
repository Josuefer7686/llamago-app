'use client';

import { useAppStore } from '@/store/useAppStore';
import { motion } from 'motion/react';
import { QrCode, Wifi } from 'lucide-react';
import { haptics } from '@/utils/haptics';

interface LlamaGoCardProps {
  holderName?: string;
  balance?: number;
  accountNumber?: string;
  onTopupClick?: () => void;
  onOpenTopup?: () => void;
}

export const LlamaGoCard = ({
  holderName,
  balance: propBalance,
  accountNumber: propAccountNumber,
  onTopupClick,
  onOpenTopup,
}: LlamaGoCardProps) => {
  const { user } = useAppStore();

  const handleTopup = onTopupClick || onOpenTopup || (() => {});
  const balance = propBalance !== undefined ? propBalance : (user?.walletBalance ?? 0);
  const cardName = holderName ? holderName.toUpperCase() : (user?.name ? user.name.toUpperCase() : 'CONDUCTOR LLAMAGO');
  const accountNumber = propAccountNumber || user?.accountNumber || 'RBT-4820-9182';

  return (
    <div className="w-full relative group">
      <motion.div
        initial={{ scale: 0.96, opacity: 0, y: 12 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ type: 'spring', damping: 28, stiffness: 360 }}
        className="relative w-full overflow-hidden rounded-[24px] border border-[#F5C542]/50 bg-gradient-to-br from-[#2B2410] via-[#15140E] to-[#0B0C0A] p-5 text-white shadow-[0_20px_48px_rgba(0,0,0,0.72)]"
      >
        {/* Brillo metálico diagonal GPU-only */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-[#FFEB12]/14 to-transparent animate-[ny-sheen_5.4s_ease-in-out_infinite]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-[#FFEB12]/16 blur-3xl"
        />

        {/* Fila superior: Chip metálico + Contactless + Marca */}
        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-10 items-center justify-center rounded-md border border-[#F5C542]/60 bg-gradient-to-br from-[#FFF199] via-[#EAB308] to-[#926912] shadow-inner">
              <div className="grid h-4 w-6 grid-cols-3 gap-[1px] opacity-65">
                <span className="border border-black/40" />
                <span className="border border-black/40" />
                <span className="border border-black/40" />
              </div>
            </div>
            <Wifi className="h-4 w-4 rotate-90 text-[#DFD2A6]/80" />
          </div>

          <div className="text-right leading-none">
            <p className="font-display text-[13.5px] font-black tracking-[0.06em]">
              <span className="text-[#FFEB12]">LLAMA</span>
              <span className="text-white">GO</span>
            </p>
            <p className="mt-0.5 text-[8.5px] font-bold tracking-[0.16em] text-[#C8BE98]">
              DRIVER CARD
            </p>
          </div>
        </div>

        {/* Saldo + Botón rápido de Recargar QR */}
        <div className="relative z-10 mt-5 flex items-end justify-between gap-2">
          <div>
            <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#D8CFAF]">
              Saldo disponible
            </p>
            <p className="mt-1 font-display text-[34px] font-black leading-none tracking-[-0.04em] text-[#FFEB12] tabular-nums drop-shadow-[0_2px_14px_rgba(255,235,18,0.22)]">
              Bs {balance.toFixed(2)}
            </p>
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            onClick={() => {
              haptics.impact();
              handleTopup();
            }}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-gradient-to-b from-[#FFF24A] to-[#FFEB12] px-3.5 py-2 text-[11.5px] font-black text-[#090A08] shadow-[0_8px_20px_rgba(255,235,18,0.28)]"
          >
            <QrCode className="h-3.5 w-3.5 stroke-[2.5]" />
            <span>Recargar</span>
          </motion.button>
        </div>

        {/* Pie estilo tarjeta bancaria */}
        <div className="relative z-10 mt-5 flex items-end justify-between border-t border-white/10 pt-3">
          <div className="min-w-0 pr-2">
            <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#9E9780]">Titular</p>
            <p className="mt-0.5 truncate text-[12px] font-extrabold tracking-[0.06em] text-white">
              {cardName}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-[#9E9780]">Comisión Bs 1</p>
            <p className="mt-0.5 font-mono text-[11px] font-bold tracking-wider text-[#FFF2A6]">
              {accountNumber}
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
