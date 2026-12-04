'use client';

import { Bike, Car, Clock, Crown, Snowflake, Zap, Wallet } from 'lucide-react';
import type { ServiceType } from '@/store/useAppStore';
import { haptics } from '@/utils/haptics';
import { getFares, TIER_ORDER, type TierId } from '@/lib/fares';

export interface TierChoice { service: ServiceType; tier: TierId | null }

const ICON: Record<TierId, typeof Car> = { ECO: Wallet, STANDARD: Car, FAST: Zap, COMFORT: Snowflake, PREMIUM: Crown };

interface Props {
  value: TierChoice;
  onChange: (c: TierChoice) => void;
  /** Precio de cada opción (ya con categoría) */
  getFare: (service: ServiceType, tier: TierId | null) => number;
  /** Minutos hasta que llega el conductor más cercano de cada tipo (null = no hay conductores cerca) */
  eta: (service: ServiceType, tier: TierId | null) => number | null;
}

/**
 * Santa Cruz: lista de opciones como Uber / Yango: Moto y autos de varias categorías, cada una con su precio y su espera.
 * "Ahorro" es más barato pero tarda más; "Rápido" cuesta más y se asigna primero.
 */
export function TierPicker({ value, onChange, getFare, eta }: Props) {
  const cfg = getFares();
  const rows: { key: string; service: ServiceType; tier: TierId | null; label: string; desc: string; Icon: typeof Car }[] = [];
  if (cfg.vehicles.includes('MOTOTAXI')) rows.push({ key: 'MOTO', service: 'MOTOTAXI', tier: null, label: 'Moto', desc: 'Sin tráfico, precios bajos · 1 pasajero', Icon: Bike });
  if (cfg.vehicles.includes('TAXI_AUTO')) {
    for (const id of TIER_ORDER) {
      const t = cfg.tiers?.[id];
      if (t?.enabled) rows.push({ key: id, service: 'TAXI_AUTO', tier: id, label: t.label, desc: t.desc, Icon: ICON[id] });
    }
  }
  return (
    <div role="radiogroup" aria-label="Elige tu viaje" className="space-y-2">
      {rows.map((r) => {
        const selected = value.service === r.service && value.tier === r.tier;
        const mins = eta(r.service, r.tier);
        return (
          <button
            key={r.key} type="button" role="radio" aria-checked={selected}
            onClick={() => { haptics.selection(); onChange({ service: r.service, tier: r.tier }); }}
            className={`flex min-h-16 w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition-[transform,background-color,border-color] duration-150 active:scale-[0.98] ${selected ? 'border-gold-primary bg-gold-primary/[0.12]' : 'border-white/10 bg-surface-2'}`}
          >
            <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${selected ? 'bg-gold-primary text-background' : 'bg-white/[0.06] text-gold-primary'}`}><r.Icon className="h-[22px] w-[22px]" aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-[15px] font-bold leading-tight">
                {r.label}
                {r.tier === 'ECO' && <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-emerald-300">Económico</span>}
                {r.tier === 'FAST' && <span className="rounded-full bg-gold-primary/20 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-gold-light">Prioridad</span>}
              </span>
              <span className="block truncate text-[12px] text-text-secondary">{r.desc}</span>
              <span className="mt-0.5 flex items-center gap-1 text-[12px] font-semibold text-text-secondary">
                <Clock className="h-3 w-3" aria-hidden />
                {r.tier === 'ECO' ? (mins != null ? `~${mins + 4}–${mins + 9} min` : 'Puede tardar más') : mins != null ? `Llega en ~${mins} min` : 'Buscando conductores'}
              </span>
            </span>
            <span className="shrink-0 font-display text-xl font-extrabold tabular-nums text-gold-primary">Bs {getFare(r.service, r.tier)}</span>
          </button>
        );
      })}
    </div>
  );
}
