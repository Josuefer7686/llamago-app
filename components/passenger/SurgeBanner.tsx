import { CloudRain, Moon } from 'lucide-react';
import type { SurgeInfo } from '@/lib/surge';

/** Explica en una línea por qué el precio sugerido es mayor. */
export function SurgeBanner({ surge, extra, compact = false, driver = false }: { surge: SurgeInfo; extra: number; compact?: boolean; driver?: boolean }) {
  if ((!extra && !driver) || (!surge.raining && !surge.night)) return null;
  const why = surge.raining && surge.night ? 'Lluvia y noche' : surge.raining ? 'Está lloviendo' : 'Tarifa nocturna';
  const Icon = surge.raining ? CloudRain : Moon;
  return (
    <div role="status" className={`flex items-center gap-2.5 rounded-2xl border border-sky-400/30 bg-sky-400/10 text-sky-100 ${compact ? 'px-3 py-2' : 'p-3'}`}>
      <Icon className="h-5 w-5 shrink-0 text-sky-300" aria-hidden />
      <p className="min-w-0 flex-1 text-xs leading-snug">
        <span className="block font-bold text-white">{driver ? `${why}: viajes con recargo` : `${why}: +Bs ${extra}`}</span>
        {driver && <span className="block">Los pasajeros ven un precio mayor. ¡Cuídate!</span>}
        {!compact && !driver && <span className="block">{surge.night && !surge.raining ? 'De 11 pm a 6 am el viaje cuesta un poco más. ' : ''}Es un sacrificio para el conductor.</span>}
      </p>
    </div>
  );
}
