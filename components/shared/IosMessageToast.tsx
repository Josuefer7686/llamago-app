'use client';

import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { MessageSquare, X, ChevronRight } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { audio } from '@/utils/audio';
import { haptics } from '@/utils/haptics';
import { notifications } from '@/utils/notifications';

export interface ToastMessageData {
  id: string;
  senderName: string;
  senderAvatar?: string;
  text: string;
  time: string;
}

interface IosMessageToastProps {
  toast: ToastMessageData | null;
  onClose: () => void;
  onOpenChat: () => void;
}

export const IosMessageToast = ({ toast, onClose, onOpenChat }: IosMessageToastProps) => {
  const lastAlertedToastIdRef = useRef<string | null>(null);

  // Play sound, vibration and native notification ONCE per unique message ID (strictly zero infinite loop)
  useEffect(() => {
    if (toast && toast.id && toast.id !== lastAlertedToastIdRef.current) {
      lastAlertedToastIdRef.current = toast.id;

      // Play iOS message chime sound & rhythmic haptic vibration pattern
      audio.messageReceived();
      haptics.notification();

      // Trigger native browser notification if allowed
      notifications.sendNativeNotification(
        `LlamaGO: ${toast.senderName}`,
        toast.text,
        toast.senderAvatar
      );
    }
  }, [toast]);

  // Auto-dismiss after 5.5s
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => {
        onClose();
      }, 5500);

      return () => clearTimeout(timer);
    }
  }, [toast, onClose]);

  const initials = toast?.senderName
    ? toast.senderName.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('')
    : 'LG';

  return (
    <AnimatePresence>
      {toast && (
        <div className="fixed top-2.5 left-1/2 -translate-x-1/2 z-[100] w-[92%] max-w-[400px] pointer-events-auto">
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
              onOpenChat();
              onClose();
            }}
            className="px-3.5 py-2.5 rounded-[26px] bg-[#090A08]/[0.97] border border-[#38BDF8]/35 backdrop-blur-2xl shadow-[0_18px_44px_rgba(0,0,0,0.85)] text-white flex items-center justify-between gap-3 cursor-pointer group active:scale-[0.98] transition-transform"
          >
            {/* Avatar limpio o iniciales (nunca foto de stock) */}
            <div className="relative shrink-0">
              {toast.senderAvatar ? (
                <div className="w-10 h-10 rounded-full overflow-hidden border border-[#F5C542]/50 bg-[#141511]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={toast.senderAvatar}
                    alt={toast.senderName}
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#2B2410] to-[#141511] border border-[#F5C542]/45 flex items-center justify-center text-[#FFEB12] text-xs font-extrabold">
                  {initials || <MessageSquare className="w-4 h-4" />}
                </div>
              )}
            </div>

            {/* Contenido del mensaje */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-extrabold text-white truncate">{toast.senderName}</span>
                <span className="text-[10px] text-[#7DD3FC] font-bold shrink-0 tabular-nums">{toast.time}</span>
              </div>
              <p className="text-[11.5px] text-[#B8B8AE] truncate mt-0.5 font-medium leading-tight">
                {toast.text}
              </p>
            </div>

            {/* Píldora "Ver" propia para mensajes */}
            <div className="flex items-center gap-1 shrink-0">
              <span className="px-2.5 py-1 rounded-full bg-[#38BDF8]/18 text-[#7DD3FC] text-[10.5px] font-extrabold group-hover:bg-[#38BDF8] group-hover:text-[#090A08] transition">
                Ver
              </span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                aria-label="Cerrar notificación"
                className="p-1 rounded-full text-[#8E8E86] hover:text-white"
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
