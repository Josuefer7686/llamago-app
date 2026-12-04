'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { REGIONS, type RegionId } from '@/lib/regions';
import { fmtAgo } from './format';
import type { LivePerson } from './LiveMap';

const LiveMap = dynamic(() => import('./LiveMap'), { ssr: false, loading: () => <div className="grid h-full place-items-center text-sm text-text-secondary">Cargando mapa…</div> });

type Person = LivePerson & { region: RegionId; phone: string };

const VEHICLES: Record<string, string> = { MOTOTAXI: 'Mototaxi', TAXI_AUTO: 'Taxi auto', MOTOCAR: 'Motocar' };

/** Mapa en vivo: conductores y pasajeros con la app abierta ahora (solo para mirar). */
export function LiveMapView({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [region, setRegion] = useState<RegionId>('RIBERALTA');
  const [people, setPeople] = useState<Person[] | null>(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/live-map', { cache: 'no-store' });
      if (r.status === 401) return onUnauthorized();
      const j = await r.json();
      if (!j.ok) throw new Error(j.error);
      setPeople(j.people); setErr('');
    } catch (e: any) { setErr(e?.message || 'No se pudo cargar.'); }
  }, [onUnauthorized]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial y cada 10 s con la pestaña visible
    void load();
    const t = setInterval(() => { if (!document.hidden) void load(); }, 10_000);
    return () => clearInterval(t);
  }, [load]);

  const inRegion = useMemo(() => (people || []).filter((p) => p.region === region), [people, region]);
  const drivers = inRegion.filter((p) => p.role === 'DRIVER');
  const passengers = inRegion.filter((p) => p.role === 'PASSENGER');
  const noGps = inRegion.filter((p) => p.lat == null).length;
  const center: [number, number] = [REGIONS[region].center.lat, REGIONS[region].center.lng];

  const list = (title: string, rows: Person[], dot: string) => (
    <div>
      <p className="mb-1 flex items-center gap-2 text-sm font-bold text-white"><span className={`h-2.5 w-2.5 rounded-full ${dot}`} />{title} ({rows.length})</p>
      {rows.length === 0 ? <p className="text-sm text-text-secondary">Nadie ahora.</p> : (
        <ul className="space-y-1">
          {rows.map((p) => (
            <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-3 rounded-lg bg-white/[0.04] px-3 py-1.5 text-sm">
              <span className="min-w-0 break-words font-semibold text-white">{p.name}{p.role === 'DRIVER' && p.vehicle ? <span className="font-normal text-text-secondary"> · {VEHICLES[p.vehicle] || p.vehicle}{p.working ? ' · en servicio' : ''}</span> : null}</span>
              <span className="shrink-0 text-xs text-text-secondary">{p.lat == null ? 'sin GPS · ' : ''}{fmtAgo(p.at)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Mapa en vivo</h2>
          <p className="text-sm text-text-secondary">Quién tiene la app abierta ahora (últimos 3 min). Se actualiza solo cada 10 s.</p>
        </div>
        <div className="flex gap-1 rounded-xl bg-white/[0.06] p-1">
          {(Object.keys(REGIONS) as RegionId[]).map((id) => (
            <button key={id} onClick={() => setRegion(id)} aria-pressed={region === id}
              className={`min-h-9 rounded-lg px-3 text-sm font-bold ${region === id ? 'bg-gold-primary text-black' : 'text-white/80'}`}>{REGIONS[id].name}</button>
          ))}
        </div>
      </div>
      {err && <p className="mb-3 text-sm text-red-400">Error: {err}</p>}
      {!people ? <p className="text-sm text-text-secondary">Cargando…</p> : (
        <>
          <div className="h-[460px] overflow-hidden rounded-2xl border border-white/10">
            <LiveMap people={inRegion} center={center} />
          </div>
          <p className="mt-2 text-xs text-text-secondary">
            🟠 Conductores (más claro = app abierta pero sin conectarse a trabajar) · 🔵 Pasajeros.
            {noGps > 0 ? ` ${noGps} no se ven en el mapa porque su teléfono aún no manda ubicación (se actualiza al abrir la app nueva).` : ''}
          </p>
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            {list('Conductores', drivers, 'bg-amber-500')}
            {list('Pasajeros', passengers, 'bg-blue-500')}
          </div>
        </>
      )}
    </div>
  );
}
