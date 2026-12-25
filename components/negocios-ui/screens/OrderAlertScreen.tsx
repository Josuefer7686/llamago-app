'use client';

import { motion } from 'motion/react';
import { BellRing, Bike, Check, CheckCircle2, MessageSquareText } from 'lucide-react';
import { formatAgo, shortOrderCode, type PortalOrder } from '../types';
import { IosButton, IOS_SPRING } from '../IosPrimitives';

export function OrderAlertScreen({
  order,
  onAccept,
}: {
  order: PortalOrder;
  onAccept: () => void;
}) {
  const isQr = order.paymentMethod === 'QR';
  const code = shortOrderCode(order.id);

  return (
    <div className="relative flex min-h-full flex-col justify-between overflow-hidden px-5 pb-7 pt-[max(2rem,env(safe-area-inset-top))]">
      {/* Resplandor radial dorado respirando */}
      <motion.div
        aria-hidden
        animate={{ opacity: [0.55, 0.95, 0.55], scale: [1, 1.07, 1] }}
        transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute -top-24 left-1/2 h-[380px] w-[520px] -translate-x-1/2 rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(229,184,75,0.34) 0%, rgba(229,184,75,0.09) 48%, transparent 74%)',
        }}
      />

      {/* Encabezado urgente pero elegante */}
      <div className="relative z-10 flex flex-col items-center text-center">
        <motion.div
          animate={{ scale: [1, 1.035, 1] }}
          transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
          className="inline-flex items-center gap-2 rounded-full bg-gradient-to-b from-[#F2CE72] to-[#E0AF3E] px-4.5 py-2 text-[12.5px] font-extrabold uppercase tracking-[0.04em] text-[#0B0B0D] shadow-[0_8px_28px_rgba(229,184,75,0.35)]"
        >
          <motion.span
            animate={{ rotate: [0, -14, 14, -10, 10, 0] }}
            transition={{ duration: 1.2, repeat: Infinity, repeatDelay: 0.8 }}
          >
            <BellRing className="h-4 w-4 stroke-[2.3]" />
          </motion.span>
          Nuevo pedido · alistar ahora
        </motion.div>

        <motion.h1
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={IOS_SPRING}
          className="mt-5 text-[44px] font-extrabold leading-none tracking-[-0.035em] text-white"
        >
          Pedido {code}
        </motion.h1>

        <div className="mt-3 flex items-center gap-2 text-[16.5px] font-medium text-[#E5B84B]">
          <span className="relative flex h-2.5 w-2.5">
            <motion.span
              animate={{ scale: [1, 2.2], opacity: [0.8, 0] }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'easeOut' }}
              className="absolute inset-0 rounded-full bg-[#34D399]"
            />
            <span className="relative h-2.5 w-2.5 rounded-full bg-[#34D399]" />
          </span>
          {formatAgo(order.createdAtMs) === 'ahora'
            ? 'Ahora mismo'
            : `Hace ${formatAgo(order.createdAtMs)}`}
        </div>
      </div>

      {/* Tarjeta central de alto contraste con borde dorado */}
      <motion.div
        initial={{ y: 24, opacity: 0, scale: 0.96 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        transition={{ ...IOS_SPRING, delay: 0.08 }}
        className="relative z-10 my-5 rounded-[28px] border border-[#E5B84B]/65 bg-[#121216]/94 p-5 shadow-[0_20px_55px_rgba(0,0,0,0.65),0_0_32px_rgba(229,184,75,0.12)] backdrop-blur-xl"
      >
        <ul className="max-h-[34vh] space-y-3.5 overflow-y-auto pr-1">
          {order.items.map((item, idx) => (
            <li key={`${item.name}-${idx}`} className="flex items-start gap-2.5">
              <span className="mt-2.5 h-2 w-2 shrink-0 rounded-full bg-white" />
              <div className="min-w-0">
                <p className="text-[19px] font-bold leading-snug tracking-[-0.02em] text-white">
                  <span className="text-[#F2CE72]">{item.qty}×</span> {item.name}
                </p>
                {item.optionsLabel && (
                  <p className="mt-0.5 text-[14px] text-[#9A9AA2]">{item.optionsLabel}</p>
                )}
                {item.notes && (
                  <p className="mt-0.5 text-[13.5px] font-medium text-[#F2CE72]">“{item.notes}”</p>
                )}
              </div>
            </li>
          ))}
        </ul>

        {order.note && (
          <div className="mt-4 flex items-center gap-2.5 rounded-[14px] border border-white/8 bg-[#1E1E22] px-3.5 py-2.5 text-[14px] text-white/90">
            <MessageSquareText className="h-4.5 w-4.5 shrink-0 text-white/70" />
            <span>Nota: “{order.note}”</span>
          </div>
        )}

        <div className="my-4 h-px bg-white/8" />

        <div className="flex items-center gap-2.5 rounded-[12px] bg-[#34D399] px-3.5 py-2.5 text-[13.5px] font-bold text-[#072419] shadow-[0_6px_18px_rgba(52,211,153,0.25)]">
          <CheckCircle2 className="h-4.5 w-4.5 shrink-0 stroke-[2.4]" />
          <span className="truncate">
            Cliente: {order.customer || 'Cliente'} · {isQr ? 'Ya pagado por QR' : 'Pago confirmado'}
          </span>
        </div>
      </motion.div>

      {/* Pie con nota automática + 1 solo botón gigante */}
      <div className="relative z-10 space-y-4">
        <p className="mx-auto flex max-w-[330px] items-start justify-center gap-2 text-center text-[13.5px] leading-snug text-[#A0A0A8]">
          <Bike className="mt-0.5 h-4 w-4 shrink-0 text-[#9A9AA2]" />
          <span>
            Cuando el repartidor llegue y lo recoja, se marcará como entregado automáticamente.
          </span>
        </p>

        <IosButton onClick={onAccept} className="!h-[60px] !text-[17px]">
          <Check className="h-5 w-5 stroke-[2.6]" /> Entendido, ya lo estoy alistando
        </IosButton>
      </div>
    </div>
  );
}
