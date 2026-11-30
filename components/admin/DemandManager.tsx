'use client';

import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { Flame } from 'lucide-react';
import type { Hotspot } from '@/lib/hotspots';
import { boliviaHour } from '@/lib/surge';

const DemandMap = dynamic(() => import('./DemandMap'), { ssr: false, loading: () => <div className="grid h-full place-items-center text-sm text-text-secondary">Cargando mapa…</div> });

type Report = { hotspots: Hotspot[]; byHour: number[]; totals: { rides: number; delivery: number }; points: number };
const sel = 'h-10 rounded-xl border border-white/10 bg-surface-2 px-3 text-[15px]';
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;

/** Panel: dónde y cuándo se piden más viajes y deliverys (para entender la ciudad y guiar a los conductores). */
export function DemandManager({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [days, setDays] = useState(30);
  const [hour, setHour] = useState<'all' | number>('all');
  const [kind, setKind] = useState<'all' | 'ride' | 'delivery'>('all');
  const [data, setData] = useState<Report | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [nowHour] = useState(() => boliviaHour());

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const r = await fetch(`/api/admin/hotspots?days=${days}&hour=${hour}&kind=${kind}`, { cache: 'no-store' });
      if (r.status === 401) return onUnauthorized();
      const j = await r.json();
      if (!j.ok) throw new Error(j.error);
      setData(j);
    } catch { setErr('No se pudo calcular. Intenta de nuevo.'); } finally { setLoading(false); }
  }, [days, hour, kind, onUnauthorized]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carga al cambiar filtros
  useEffect(() => { void load(); }, [load]);

  const max = Math.max(1, ...(data?.byHour || [0]));
  const peak = data ? data.byHour.indexOf(Math.max(...data.byHour)) : -1;

  return (
    <div className="min-w-0 max-w-5xl">
      <header className="mb-5">
        <h1 className="font-display text-2xl font-extrabold">Demanda y zonas calientes</h1>
        <p className="mt-1 text-[15px] text-text-secondary">Dónde y a qué hora se piden más viajes. Los conductores ven las zonas 🔥 en su mapa para esperar cerca, y los pedidos avisan primero a los más cercanos.</p>
      </header>

      <div className="mb-4 flex flex-wrap gap-2">
        <select aria-label="Periodo" className={sel} value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={7}>Últimos 7 días</option><option value={30}>Últimos 30 días</option><option value={90}>Últimos 90 días</option>
        </select>
        <select aria-label="Hora" className={sel} value={hour} onChange={(e) => setHour(e.target.value === 'all' ? 'all' : Number(e.target.value))}>
          <option value="all">Todas las horas</option>
          {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hh(h)} (±1 h){h === nowHour ? ' · ahora' : ''}</option>)}
        </select>
        <select aria-label="Tipo" className={sel} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          <option value="all">Viajes y delivery</option><option value="ride">Solo viajes</option><option value="delivery">Solo delivery</option>
        </select>
        {loading && <span className="self-center text-sm text-text-secondary">Calculando…</span>}
      </div>
      {err && <p role="alert" className="mb-3 text-sm text-red-300">{err}</p>}

      {data && (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Viajes', data.totals.rides], ['Pedidos delivery', data.totals.delivery],
              ['Hora pico', peak >= 0 && data.points ? hh(peak) : '—'], ['Zonas detectadas', data.hotspots.length],
            ].map(([k, v]) => (
              <div key={k as string} className="rounded-2xl border border-white/10 bg-surface p-4">
                <p className="text-sm text-text-secondary">{k}</p>
                <p className="mt-1 font-display text-2xl font-extrabold tabular-nums">{v}</p>
              </div>
            ))}
          </div>

          <section className="mb-5 rounded-2xl border border-white/10 bg-surface p-4" aria-label="Pedidos por hora">
            <h2 className="mb-3 font-display text-base font-extrabold">Pedidos por hora del día <span className="text-sm font-normal text-text-secondary">(toca una barra para ver sus zonas)</span></h2>
            <div className="flex h-32 items-end gap-[3px]">
              {data.byHour.map((n, h) => (
                <button
                  key={h} type="button" onClick={() => setHour(hour === h ? 'all' : h)} title={`${hh(h)}: ${n} pedidos`} aria-label={`${hh(h)}: ${n} pedidos`}
                  className={`group relative flex-1 rounded-t-md transition-colors ${hour === h ? 'bg-gold-primary' : h === nowHour ? 'bg-orange-400/80' : 'bg-white/20 hover:bg-white/35'}`}
                  style={{ height: `${Math.max(3, (n / max) * 100)}%` }}
                />
              ))}
            </div>
            <div className="mt-1 flex justify-between text-[11px] tabular-nums text-text-secondary"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
          </section>

          <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
            <div className="h-[420px] overflow-hidden rounded-2xl border border-white/10"><DemandMap hotspots={data.hotspots} /></div>
            <section aria-label="Zonas más calientes">
              {!data.hotspots.length ? (
                <div className="rounded-2xl border border-dashed border-white/15 p-6 text-center">
                  <Flame className="mx-auto h-7 w-7 text-orange-300" aria-hidden />
                  <p className="mt-2 font-semibold">Todavía no hay pedidos en este periodo</p>
                  <p className="mt-1 text-sm text-text-secondary">Mientras tanto, los conductores ven zonas típicas (mercado, plaza, terminal, hospital…). Con unos 15 viajes la app empieza a aprender sola.</p>
                </div>
              ) : (
                <ol className="divide-y divide-white/10 rounded-2xl border border-white/10">
                  {data.hotspots.slice(0, 12).map((h, i) => (
                    <li key={h.id} className="flex items-center gap-3 px-4 py-3">
                      <span className="w-6 text-right font-display font-extrabold tabular-nums text-text-secondary">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{h.name || `Zona ${h.lat.toFixed(4)}, ${h.lng.toFixed(4)}`}</p>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-yellow-300 to-orange-500" style={{ width: `${h.heat}%` }} /></div>
                      </div>
                      <span className="shrink-0 text-right text-sm tabular-nums"><b>{h.total}</b><span className="block text-xs text-text-secondary">pedidos</span></span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
