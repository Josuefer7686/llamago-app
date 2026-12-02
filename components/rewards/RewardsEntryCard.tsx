'use client';

import { ChevronRight, Gift, Trophy } from 'lucide-react';
import { haptics } from '@/utils/haptics';
import { levelFor } from '@/lib/rewards';
import { useAppStore } from '@/store/useAppStore';
import { openRewards, useRewards } from './rewardsStore';

/** Entrada al Centro de Recompensas (Ingresos y Perfil). `compact` = fila del menú del perfil. */
export function RewardsEntryCard({ compact = false }: { compact?: boolean }) {
  const data = useRewards((s) => s.data);
  const freeTrips = useAppStore((s) => s.user?.freeTripsRemaining ?? 0);
  const lv = data ? levelFor(data.state.points, data.levels) : null;
  const n = data?.referral.freeTrips ?? 2;
  const open = () => { haptics.impact(); openRewards(); };

  if (compact) {
    return (
      <button onClick={open} className="w-full p-3.5 rounded-2xl bg-gold-primary/10 hover:bg-gold-primary/15 border border-gold-primary/30 flex items-center justify-between text-xs group transition active:scale-[0.98]">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-gold-primary/20 border border-gold-primary/40 flex items-center justify-center text-gold-primary shrink-0">
            <Trophy className="w-4 h-4 stroke-[2.2]" />
          </div>
          <div className="text-left">
            <span className="font-bold text-white block">Recompensas</span>
            <span className="text-[10px] text-gold-primary font-semibold">
              {lv ? `Nivel ${lv.current.name} • ${data!.state.points.toLocaleString('es-BO')} pts` : 'Misiones, niveles y premios'}
            </span>
          </div>
        </div>
        <ChevronRight className="w-4 h-4 text-gold-primary group-hover:translate-x-0.5 transition" />
      </button>
    );
  }

  return (
    <button onClick={open} className="relative w-full overflow-hidden rounded-3xl border border-gold-primary/40 bg-gradient-to-r from-gold-primary/[0.16] via-surface to-surface p-4 text-left shadow-xl transition active:scale-[0.98]">
      <div className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-gold-primary/15 blur-2xl" />
      <div className="relative flex items-center gap-3.5">
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-gold-primary/45 bg-gold-primary/15 text-gold-primary">
          <Trophy className="h-6 w-6" strokeWidth={2.2} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-black leading-tight">Recompensas</p>
          <p className="mt-0.5 truncate text-xs text-white/70">
            {lv ? <>Nivel <span className="font-bold text-gold-light">{lv.current.name}</span> · {data!.state.points.toLocaleString('es-BO')} pts</> : 'Misiones, niveles y premios'}
          </p>
          <p className="mt-1 flex items-center gap-1 text-[11px] font-bold text-gold-primary">
            <Gift className="h-3 w-3" /> Invita pasajeros: {n} viajes gratis por cada uno
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {freeTrips > 0 && (
            <span className="rounded-xl bg-gold-primary px-2 py-1 text-[11px] font-black tabular-nums text-background">{freeTrips} gratis</span>
          )}
          <ChevronRight className="h-5 w-5 text-gold-primary" />
        </div>
      </div>
    </button>
  );
}
