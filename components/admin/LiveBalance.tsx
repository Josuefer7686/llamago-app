'use client';

import { useCallback, useEffect, useState } from 'react';
import { BellRing, MessageCircle } from 'lucide-react';
import { REGIONS, type RegionId } from '@/lib/regions';
import { tripOrdinal } from '@/lib/tripCount';
import { fmtAgo, money } from './format';

interface Pulse {
  at: number; passengersOnline: number; driversOnline: number; searchingNow: number; daysObserved: number;
  byHour: { h: number; passengers: number; drivers: number; requests: number }[];
  tripsToday: { id: string; n: number; driverN: number; driverName: string; passengerName: string; price: number; at: number }[];
  tripsTodayCount: number; incomeToday: number;
}

const btn = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-50';
const hh = (h: number) => `${String(h).padStart(2, '0')}h`;

/** Panel «Pasajeros y conductores en línea»: para avisar cuando hay gente esperando y ver las horas fuertes. */
export function LiveBalance({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [region, setRegion] = useState<RegionId>('RIBERALTA');
  const [p, setP] = useState<Pulse | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/admin/pulse?region=${region}`, { cache: 'no-store' });
      if (r.status === 401) return onUnauthorized();
      const j = await r.json();
      if (!j.ok) throw new Error(j.error);
      setP(j); setErr('');
    } catch (e: any) { setErr(e?.message || 'No se pudo cargar.'); }
  }, [region, onUnauthorized]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial y cada 15 s mientras la pestaña está visible
    void load();
    const t = setInterval(() => { if (!document.hidden) void load(); }, 15_000);
    return () => clearInterval(t);
  }, [load]);

  if (!p) return <p className="mb-8 text-sm text-text-secondary">{err ? `Error: ${err}` : 'Cargando pasajeros en línea…'}</p>;

  const waText = p.searchingNow > 0
    ? `🚖 *LlamaGO*: ahora mismo ${p.searchingNow === 1 ? 'hay 1 pasajero esperando' : `hay ${p.searchingNow} pasajeros esperando`} un viaje. ¡Conéctense a la app y tómenlo! 👉 https://llamago.vercel.app`
    : `🚖 *LlamaGO*: hay ${p.passengersOnline} ${p.passengersOnline === 1 ? 'pasajero conectado' : 'pasajeros conectados'} en la app buscando taxi. ¡Conéctense! 👉 https://llamago.vercel.app`;

  const alertDrivers = async () => {
    if (!window.confirm(`¿Mandar el aviso al celular de los conductores de ${REGIONS[region].name}?`)) return;
    setBusy(true); setMsg('');
    try {
      const r = await fetch('/api/admin/alert-drivers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ region, waiting: p.searchingNow, passengersOnline: p.passengersOnline }) });
      if (r.status === 401) return onUnauthorized();
      const j = await r.json();
      setMsg(j.ok ? `Aviso enviado a ${j.sent} ${j.sent === 1 ? 'teléfono' : 'teléfonos'} (${j.drivers} conductores con avisos activados).` : `Error: ${j.error || 'No se pudo enviar.'}`);
    } catch { setMsg('Error: no se pudo enviar.'); }
    finally { setBusy(false); }
  };

  const max = Math.max(1, ...p.byHour.map((x) => Math.max(x.passengers, x.requests)));
  const best = [...p.byHour].sort((a, b) => b.passengers + b.requests - (a.passengers + a.requests)).slice(0, 3).filter((x) => x.passengers + x.requests > 0);
  const gap = p.passengersOnline > 0 && p.driversOnline === 0;

  return (
    <section className="mb-10 max-w-3xl rounded-2xl border border-gold-primary/30 bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-extrabold">Pasajeros y conductores en línea</h2>
        <div role="tablist" aria-label="Ciudad" className="flex gap-2">
          {Object.values(REGIONS).map((r) => (
            <button key={r.id} role="tab" aria-selected={region === r.id} onClick={() => { setP(null); setMsg(''); setRegion(r.id); }}
              className={`h-9 rounded-full px-3 text-sm font-semibold ${region === r.id ? 'bg-gold-primary text-background' : 'border border-white/15 text-white/80'}`}>{r.name}</button>
          ))}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3 text-center">
        {[{ n: p.passengersOnline, l: 'pasajeros en línea' }, { n: p.searchingNow, l: 'esperando conductor' }, { n: p.driversOnline, l: 'conductores en línea' }].map((x) => (
          <div key={x.l} className="rounded-xl border border-white/10 px-2 py-3">
            <p className="font-display text-3xl font-extrabold tabular-nums text-gold-primary">{x.n}</p>
            <p className="text-xs text-text-secondary">{x.l}</p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-text-secondary">En línea = abrió la app en los últimos 3 minutos. Se actualiza cada 15 segundos.</p>
      {gap && <p className="mt-3 rounded-xl border border-amber-400/30 px-3 py-2 text-sm text-amber-300">Hay pasajeros conectados y ningún conductor. Es buen momento para avisar.</p>}

      <div className="mt-4 flex flex-wrap gap-3">
        <a href={`https://wa.me/?text=${encodeURIComponent(waText)}`} target="_blank" rel="noopener noreferrer" className={`${btn} bg-emerald-500 text-background`}>
          <MessageCircle className="h-4 w-4" aria-hidden /> Avisar al grupo de WhatsApp
        </a>
        <button disabled={busy} onClick={alertDrivers} className={`${btn} bg-gold-primary text-background`}>
          <BellRing className="h-4 w-4" aria-hidden /> Avisar al celular de los conductores
        </button>
      </div>
      <p className="mt-2 text-xs text-text-secondary">WhatsApp abre con el mensaje escrito y tú eliges el grupo. El aviso al celular le llega a los conductores que activaron avisos, aunque tengan la app cerrada (máximo uno cada 5 minutos).</p>
      {msg && <p role="status" className={`mt-3 text-sm ${msg.startsWith('Error') ? 'text-rose-300' : 'text-emerald-300'}`}>{msg}</p>}

      <h3 className="mt-6 font-bold">Horas con más pasajeros</h3>
      <p className="text-xs text-text-secondary">
        Promedio de los últimos {Math.max(1, p.daysObserved)} {p.daysObserved === 1 ? 'día medido' : 'días medidos'} (hora de Bolivia).{' '}
        {p.daysObserved < 3 ? 'Todavía son pocos días: mejora con el tiempo. ' : ''}
        {best.length > 0 && <>Horas fuertes: <b className="text-white">{best.map((b) => hh(b.h)).join(', ')}</b>.</>}
      </p>
      <div className="mt-3 flex h-28 items-end gap-[3px]" role="img" aria-label="Pasajeros en línea por hora del día">
        {p.byHour.map((x) => (
          <div key={x.h} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${hh(x.h)}: ${x.passengers} pasajeros, ${x.requests} pedidos`}>
            <div className="w-full rounded-t bg-gold-primary/80" style={{ height: `${(x.passengers / max) * 100}%`, minHeight: x.passengers > 0 ? 2 : 0 }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] tabular-nums text-text-secondary"><span>00h</span><span>06h</span><span>12h</span><span>18h</span><span>23h</span></div>

      <h3 className="mt-6 font-bold">Viajes de hoy: {p.tripsTodayCount} · {money(p.incomeToday)}</h3>
      {p.tripsToday.length === 0 ? <p className="py-2 text-sm text-text-secondary">Todavía no se terminó ningún viaje hoy.</p> : (
        <ul className="mt-2 divide-y divide-white/10 rounded-xl border border-white/10">
          {p.tripsToday.slice(0, 10).map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
              <span className="min-w-0 break-words"><b>{tripOrdinal(t.n)} de hoy</b> 🎉 <span className="text-text-secondary">· {t.driverName || 'Conductor'} ({tripOrdinal(t.driverN).toLowerCase()} suyo) con {t.passengerName || 'pasajero'}</span></span>
              <span className="tabular-nums text-text-secondary">{money(t.price)} · {fmtAgo(t.at)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
