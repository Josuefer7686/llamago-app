'use client';

import { motion } from 'motion/react';
import { Clock } from 'lucide-react';
import { IosButton, IOS_SPRING, OfficialLlamaLogo } from '../IosPrimitives';

export function WaitingScreen({
  ownerName,
  restaurantName,
  onCheck,
  onLogout,
}: {
  ownerName: string;
  restaurantName: string;
  onCheck: () => void;
  onLogout: () => void;
}) {
  const firstName = (ownerName || '').trim().split(/\s+/)[0] || 'gracias';
  return (
    <div className="flex min-h-full flex-col justify-between px-6 pb-7 pt-[max(1.25rem,env(safe-area-inset-top))]">
      {/* Etiqueta superior con logotipo oficial */}
      <div className="flex flex-col items-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-[#E5B84B]/25 bg-[#E5B84B]/12 py-1 pl-1.5 pr-3.5 text-[12.5px] font-semibold text-[#E5B84B]">
          <OfficialLlamaLogo size={22} rounded="rounded-full" className="shadow-none" />
          LlamaGO Negocios
        </span>
        <div className="mt-4 h-px w-full bg-white/[0.06]" />
      </div>

      {/* Centro: reloj con halos dorados pulsando */}
      <div className="flex flex-col items-center text-center">
        <div className="relative mb-7 flex h-48 w-48 items-center justify-center">
          <motion.div
            animate={{ scale: [0.95, 1.08, 0.95], opacity: [0.45, 0.72, 0.45] }}
            transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute inset-0 rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(229,184,75,0.28) 0%, rgba(229,184,75,0.08) 46%, transparent 72%)',
            }}
          />
          <motion.span
            animate={{ scale: [0.85, 1.18], opacity: [0.45, 0] }}
            transition={{ duration: 2.8, repeat: Infinity, ease: 'easeOut' }}
            className="absolute h-40 w-40 rounded-full border border-[#E5B84B]/40"
          />
          <div className="absolute h-40 w-40 rounded-full border border-[#E5B84B]/18 bg-[#E5B84B]/[0.04]" />
          <motion.div
            initial={{ scale: 0.85, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={IOS_SPRING}
            className="relative grid h-32 w-32 place-items-center rounded-full border-2 border-[#E5B84B]/65 bg-gradient-to-b from-[#E5B84B]/24 to-[#E5B84B]/10 shadow-[0_0_55px_rgba(229,184,75,0.28)]"
          >
            <Clock className="h-14 w-14 text-[#F2CE72] stroke-[2.1]" />
          </motion.div>
        </div>

        <motion.h1
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...IOS_SPRING, delay: 0.08 }}
          className="text-[31px] font-bold tracking-[-0.03em] text-white"
        >
          ¡Gracias, {firstName}!
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...IOS_SPRING, delay: 0.14 }}
          className="mt-3 max-w-[300px] text-[16px] leading-relaxed text-[#E4E4E9]"
        >
          Tu negocio <span className="font-bold text-[#F2CE72]">{restaurantName || 'tu local'}</span>{' '}
          estará publicado próximamente en LlamaGO.
        </motion.p>
        <motion.p
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...IOS_SPRING, delay: 0.2 }}
          className="mt-3.5 max-w-[295px] text-[14px] leading-relaxed text-[#8E8E96]"
        >
          Estamos preparando todo. Cuando esté activo, esta pantalla se abrirá automáticamente para
          que recibas pedidos.
        </motion.p>
      </div>

      {/* Acciones inferiores */}
      <div className="space-y-3.5">
        <IosButton variant="ghost" onClick={onCheck} className="!rounded-full">
          Revisar si ya está listo
        </IosButton>
        <motion.button
          type="button"
          whileTap={{ scale: 0.95 }}
          onClick={onLogout}
          className="flex h-11 w-full items-center justify-center text-[15px] font-semibold text-[#F87171]"
        >
          Cerrar sesión
        </motion.button>
      </div>
    </div>
  );
}
