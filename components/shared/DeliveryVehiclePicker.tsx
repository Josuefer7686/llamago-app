'use client';

import { motion } from 'motion/react';
import { Bike, Check, Motorbike, Sparkles } from 'lucide-react';
import { haptics } from '@/utils/haptics';

export type DeliveryVehicleChoice = 'MOTOTAXI' | 'BICI';

interface Props {
  value: DeliveryVehicleChoice;
  onChange: (next: DeliveryVehicleChoice) => void;
  motoPriceLabel: string;
  bikePriceLabel: string;
  distanceKm?: number | null;
  context?: 'delivery' | 'errand';
}

/**
 * Selector táctil estilo iOS para elegir vehículo en Delivery y Mandados:
 * - Mototaxi (tradicional y más rápido)
 * - Bicicleta (NUEVO · más económico, ideal en distancias cortas)
 */
export function DeliveryVehiclePicker({
  value,
  onChange,
  motoPriceLabel,
  bikePriceLabel,
  distanceKm,
  context = 'delivery',
}: Props) {
  const isLong = typeof distanceKm === 'number' && distanceKm > 3;

  const options: {
    id: DeliveryVehicleChoice;
    title: string;
    subtitle: string;
    price: string;
    badge?: string;
    icon: typeof Motorbike;
  }[] = [
    {
      id: 'MOTOTAXI',
      title: 'Mototaxi',
      subtitle: 'Tradicional · más rápido en cualquier distancia',
      price: motoPriceLabel,
      icon: Motorbike,
    },
    {
      id: 'BICI',
      title: context === 'delivery' ? 'Delivery Bici' : 'Mandado Bici',
      subtitle: isLong
        ? 'Distancia larga · tarifa ajustada por recorrido'
        : 'Más barato y eficiente en distancias cortas',
      price: bikePriceLabel,
      badge: 'NUEVO',
      icon: Bike,
    },
  ];

  return (
    <section className="space-y-2.5" aria-label="Elegir tipo de vehículo">
      <div className="flex items-center justify-between px-0.5">
        <p className="text-[12px] font-extrabold uppercase tracking-wider text-white/80">
          ¿En qué vehículo lo quieres?
        </p>
        <span className="text-[11px] font-semibold text-gold-primary">Elige antes de pedir</span>
      </div>

      <div className="grid grid-cols-1 gap-2">
        {options.map((opt) => {
          const Icon = opt.icon;
          const selected = value === opt.id;
          const isBike = opt.id === 'BICI';

          return (
            <motion.button
              key={opt.id}
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 500, damping: 30 }}
              onClick={() => {
                haptics.selection();
                onChange(opt.id);
              }}
              className={`relative flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left touch-manipulation transition-colors ${
                selected
                  ? isBike
                    ? 'border-emerald-400/80 bg-emerald-500/[0.11] shadow-[0_8px_24px_-10px_rgba(16,185,129,0.45)]'
                    : 'border-gold-primary/80 bg-gold-primary/[0.10] shadow-[0_8px_24px_-10px_rgba(252,234,13,0.35)]'
                  : 'border-white/10 bg-[#151613] hover:border-white/20'
              }`}
            >
              <span
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border transition-colors ${
                  selected
                    ? isBike
                      ? 'border-emerald-400/60 bg-emerald-400 text-[#070807]'
                      : 'border-gold-primary bg-gold-primary text-[#070807]'
                    : isBike
                    ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300'
                    : 'border-gold-primary/30 bg-gold-primary/10 text-gold-primary'
                }`}
              >
                <Icon className="h-5 w-5" />
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[14px] font-extrabold text-white">{opt.title}</span>
                  {opt.badge && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-400 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-[#070807]">
                      <Sparkles className="h-2.5 w-2.5" />
                      {opt.badge}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[11.5px] leading-snug text-white/65">{opt.subtitle}</p>
              </div>

              <div className="flex shrink-0 flex-col items-end gap-1">
                <span
                  className={`text-[13px] font-black tabular-nums ${
                    isBike ? 'text-emerald-300' : 'text-gold-primary'
                  }`}
                >
                  {opt.price}
                </span>
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full border transition-colors ${
                    selected
                      ? isBike
                        ? 'border-emerald-400 bg-emerald-400 text-[#070807]'
                        : 'border-gold-primary bg-gold-primary text-[#070807]'
                      : 'border-white/20 bg-transparent text-transparent'
                  }`}
                >
                  <Check className="h-3 w-3 stroke-[3]" />
                </span>
              </div>
            </motion.button>
          );
        })}
      </div>
    </section>
  );
}
