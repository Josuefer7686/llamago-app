'use client';

import { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Wallet, Sparkles, X, ChevronRight, CheckCircle2, AlertTriangle } from 'lucide-react';
import { haptics } from '@/utils/haptics';
import { audio } from '@/utils/audio';

export interface DynamicIslandBannerData {
  id: string;
  type: 'WALLET_APPROVED' | 'WALLET_REJECTED' | 'SYSTEM_INFO';
  title: string;
  subtitle: string;
  amount?: number;
  time?: string;
  data?: any;
}

interface IosDynamicIslandNotificationProps {
  banner: DynamicIslandBannerData | null;
  onClose: () => void;
  onAction?: (banner: DynamicIslandBannerData) => void;
}

export const IosDynamicIslandNotification = ({
  banner,
  onClose,
  onAction,
}: IosDynamicIslandNotificationProps) => {
  const lastAlertedId = useRef<string | null>(null);

  // Play sound and haptics when banner pops up
  useEffect(() => {
    if (banner && banner.id && banner.id !== lastAlertedId.current) {
      lastAlertedId.current = banner.id;

      if (banner.type === 'WALLET_APPROVED') {
        audio.walletApprovedChime();
        haptics.walletApprovalSuccess();
      } else if (banner.type === 'WALLET_REJECTED') {
        haptics.error();
      } else {
        audio.messageReceived();
        haptics.notification();
      }
    }
  }, [banner]);

  // Auto-dismiss after 6.5 seconds
  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => {
      onClose();
    }, 6500);
    return () => clearTimeout(timer);
  }, [banner, onClose]);

  return (
    <AnimatePresence>
      {banner && (
        <div className="fixed top-2.5 sm:top-4 left-1/2 -translate-x-1/2 z-[110] w-[92%] max-w-[400px] pointer-events-auto">
          <motion.div
            drag="y"
            dragConstraints={{ top: -48, bottom: 0 }}
            dragElastic={0.22}
            onDragEnd={(_, info) => {
              if (info.offset.y < -16 || info.velocity.y < -120) {
                haptics.selection();
                onClose();
              }
            }}
            initial={{ y: -72, opacity: 0, scale: 0.78 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -72, opacity: 0, scale: 0.82 }}
            transition={{ type: 'spring', damping: 28, stiffness: 440 }}
            onClick={() => {
              haptics.selection();
              if (onAction) onAction(banner);
              onClose();
            }}
            className={`px-3.5 py-2.5 rounded-[26px] bg-[#090A08]/[0.97] backdrop-blur-2xl text-white flex items-center justify-between gap-3 cursor-pointer shadow-[0_18px_44px_rgba(0,0,0,0.85)] border transition-transform active:scale-[0.98] ${
              banner.type === 'WALLET_APPROVED'
                ? 'border-emerald-400/45'
                : banner.type === 'WALLET_REJECTED'
                ? 'border-rose-400/45'
                : 'border-[#F5C542]/40'
            }`}
          >
            {/* Icono limpio (sin puntitos genéricos) */}
            <motion.div
              initial={{ scale: 0.7, rotate: -10 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 520, damping: 24 }}
              className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center ${
                banner.type === 'WALLET_APPROVED'
                  ? 'bg-emerald-500/20 text-emerald-400'
                  : banner.type === 'WALLET_REJECTED'
                  ? 'bg-rose-500/20 text-rose-400'
                  : 'bg-[#FFEB12]/20 text-[#FFEB12]'
              }`}
            >
              {banner.type === 'WALLET_APPROVED' ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : banner.type === 'WALLET_REJECTED' ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <Wallet className="w-5 h-5" />
              )}
            </motion.div>

            {/* Texto */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-extrabold tracking-tight text-white truncate">
                  {banner.title}
                </span>
                <span className="text-[10px] font-bold text-[#A8A8A0] shrink-0 tabular-nums">
                  {banner.time || 'Ahora'}
                </span>
              </div>
              <p className="text-[11.5px] text-[#B8B8AE] truncate mt-0.5 font-medium leading-tight">
                {banner.subtitle}
              </p>
            </div>

            {/* Acción + cierre */}
            <div className="flex items-center gap-1 shrink-0">
              <span
                className={`px-2.5 py-1 rounded-full text-[10.5px] font-extrabold flex items-center gap-0.5 ${
                  banner.type === 'WALLET_APPROVED'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-[#FFEB12]/18 text-[#FFEB12]'
                }`}
              >
                <span>Ver</span>
                <ChevronRight className="w-3 h-3 stroke-[3]" />
              </span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  haptics.selection();
                  onClose();
                }}
                aria-label="Cerrar aviso"
                className="p-1 rounded-full text-[#8E8E86] hover:text-white transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
