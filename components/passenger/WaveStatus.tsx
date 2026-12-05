'use client';

import { useEffect, useState } from 'react';
import { Radio } from 'lucide-react';
import { WAVES, waveAt } from '@/lib/dispatch';

const km = (n: number) => `${String(n).replace('.', ',')} km`;

/** "Avisando a conductores a menos de 1,2 km · en 12 s ampliamos a 2,5 km": el pasajero entiende qué pasa. */
export function WaveStatus({ createdAtMs }: { createdAtMs?: number }) {
  const [now, setNow] = useState(() => Date.now());
  const [mountedAt] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const w = waveAt(now - (createdAtMs || mountedAt));
  const next = WAVES[w.index + 1];
  const last = !Number.isFinite(w.radiusKm);
  return (
    <div className="rounded-2xl bg-white/[0.04] px-3 py-2.5 text-left" aria-live="polite">
      <p className="flex items-center gap-2 text-[13px] font-semibold text-white">
        <Radio className="h-4 w-4 shrink-0 animate-pulse text-gold-primary" aria-hidden />
        {last ? 'Avisando a todos los conductores' : `Avisando a los conductores a menos de ${km(w.radiusKm)}`}
      </p>
      <div className="mt-2 flex gap-1" aria-hidden>
        {WAVES.map((_, i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${i <= w.index ? 'bg-gold-primary' : 'bg-white/10'}`} />
        ))}
      </div>
      <p className="mt-1.5 text-xs text-text-secondary">
        {last ? 'Tu solicitud ya les llegó a todos los conductores disponibles de este vehículo.' : `Primero los más cercanos, así llegan más rápido.${next && w.nextInSec != null ? ` En ${w.nextInSec} s ampliamos a ${Number.isFinite(next.radiusKm) ? km(next.radiusKm) : 'todos'}.` : ''}`}
      </p>
    </div>
  );
}
