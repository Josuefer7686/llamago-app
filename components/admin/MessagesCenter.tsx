'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { BellRing, MapPin, MessageCircle, Send } from 'lucide-react';
import { REGIONS, type RegionId } from '@/lib/regions';
import { fmtAgo } from './format';

interface Report {
  total: number; unservedCount: number; quickHidden: number; uniquePassengers: number; waitMedianS: number | null;
  byHour: { h: number; requests: number; unserved: number }[];
  services: Record<string, number>; peak: number[];
  topDestinations: { name: string; count: number }[];
  topZones: { lat: number; lng: number; n: number }[];
  passengers: { id: string; name: string; phone: string; count: number; last: number; lastDest: string; hasPush: boolean }[];
}
interface Person { id: string; name: string; role: string }

const input = 'w-full rounded-xl border border-white/10 bg-surface-2 px-3 py-2.5 text-[15px] outline-none focus:border-gold-primary/60';
const btn = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-50';
const card = 'rounded-2xl border border-white/10 bg-surface p-5';
const hh = (h: number) => `${h}h`;
const SERVICE: Record<string, string> = { MOTOTAXI: 'Mototaxi', TAXI_AUTO: 'Taxi auto', MOTOCAR: 'Motocar', REMOLCADA: 'Remolcada' };

const waLink = (phone: string, name: string) => {
  const d = phone.replace(/\D/g, '');
  const first = name.trim().split(/\s+/)[0] || '';
  const t = `Hola ${first.charAt(0).toUpperCase() + first.slice(1).toLowerCase()} 👋, te escribimos de LlamaGO 🚖. Vimos que pediste un viaje y no encontraste conductor, perdón por eso 🙏. Ya hay conductores disponibles: vuelve a pedir tu mototaxi aquí 👉 https://llamago.vercel.app`;
  return d ? `https://wa.me/${d}?text=${encodeURIComponent(t)}` : '';
};

/** «Mensajes y pedidos»: análisis de pedidos, horas pico y envío de avisos al celular (con prueba). */
export function MessagesCenter({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [region, setRegion] = useState<RegionId>('RIBERALTA');
  const [days, setDays] = useState(14);
  const [hideQuick, setHideQuick] = useState(true);
  const [rep, setRep] = useState<Report | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [testId, setTestId] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<'drivers' | 'passengers' | 'list'>('drivers');

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/admin/demand-report?region=${region}&days=${days}&hideQuick=${hideQuick ? 1 : 0}`, { cache: 'no-store' });
      if (r.status === 401) return onUnauthorized();
      const j = await r.json();
      if (!j.ok) throw new Error(j.error);
      setRep(j); setErr('');
    } catch (e: any) { setErr(e?.message || 'No se pudo cargar.'); }
  }, [region, days, hideQuick, onUnauthorized]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carga al abrir y al cambiar filtros
  useEffect(() => { setRep(null); void load(); }, [load]);
  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch('/api/admin/send-message', { cache: 'no-store' });
        if (r.status === 401) return onUnauthorized();
        const j = await r.json();
        if (j.ok) { setPeople(j.people); setTestId((c) => c || j.people[0]?.id || ''); }
      } catch { /* sin lista */ }
    })();
  }, [onUnauthorized]);

  const peakText = useMemo(() => {
    if (!rep || rep.peak.length === 0) return '';
    return rep.peak.map((h) => `${hh(h)}–${hh(h + 1)}`).join(', ');
  }, [rep]);

  const unservedReachable = rep?.passengers.filter((p) => p.hasPush).map((p) => p.id) ?? [];

  const send = async (payload: Record<string, unknown>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true); setMsg('');
    try {
      const r = await fetch('/api/admin/send-message', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (r.status === 401) return onUnauthorized();
      const j = await r.json();
      setMsg(j.ok ? `Enviado a ${j.sent} ${j.sent === 1 ? 'teléfono' : 'teléfonos'}. Le llega a ${j.reachable} de ${j.targeted} personas (las demás no activaron avisos).` : `Error: ${j.error || 'No se pudo enviar.'}`);
    } catch { setMsg('Error: no se pudo enviar.'); }
    finally { setBusy(false); }
  };

  const templates = {
    peak: () => { setAudience('drivers'); setTitle('🚖 Hay pasajeros a estas horas'); setBody(rep ? `Las horas con más pedidos son ${peakText || 'las mañanas'}. ${rep.unservedCount} ${rep.unservedCount === 1 ? 'pasajero se quedó' : 'pasajeros se quedaron'} sin conductor. ¡Conéctate a esas horas!` : ''); },
    back: () => { setAudience('list'); setTitle('🚖 ¡Ya hay conductores disponibles!'); setBody('Perdón por la espera. Ahora sí hay conductores conectados: pide tu mototaxi en LlamaGO.'); },
    free: () => { setAudience('drivers'); setTitle(''); setBody(''); },
  };

  const max = Math.max(1, ...(rep?.byHour.map((x) => x.requests) ?? [1]));

  return (
    <div className="min-w-0 max-w-4xl">
      <header className="mb-5">
        <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold"><BellRing className="h-6 w-6 text-gold-primary" /> Mensajes y pedidos</h1>
        <p className="mt-1 text-[15px] text-text-secondary">Mira cuántos pidieron, a qué hora y quiénes se quedaron sin conductor. Desde aquí les mandas un aviso al celular (o WhatsApp).</p>
      </header>

      {msg && <p role="status" className={`mb-4 rounded-xl border px-4 py-2.5 text-sm ${msg.startsWith('Error') ? 'border-rose-400/30 text-rose-300' : 'border-emerald-400/30 text-emerald-300'}`}>{msg}</p>}

      <div className="space-y-6">
        <section className={card}>
          <h2 className="font-display text-lg font-extrabold">1. Probar que las notificaciones funcionan</h2>
          <p className="text-sm text-text-secondary">Manda un aviso de prueba a una persona que tenga avisos activados (elige tu propia cuenta y mira tu celular).</p>
          {people.length === 0 ? <p className="mt-3 text-sm text-amber-300">Nadie tiene avisos activados todavía.</p> : (
            <div className="mt-3 flex flex-wrap gap-3">
              <select value={testId} onChange={(e) => setTestId(e.target.value)} className={`${input} max-w-xs`} aria-label="Persona">
                {people.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.role === 'DRIVER' ? 'conductor' : 'pasajero'}</option>)}
              </select>
              <button disabled={busy || !testId} onClick={() => send({ audience: 'user', userId: testId, title: '🔔 Prueba de LlamaGO', body: 'Si ves este aviso, las notificaciones funcionan ✅' })} className={`${btn} bg-gold-primary text-background`}>
                <Send className="h-4 w-4" aria-hidden /> Enviar prueba
              </button>
            </div>
          )}
          <p className="mt-2 text-xs text-text-secondary">{people.length} {people.length === 1 ? 'persona tiene' : 'personas tienen'} avisos activados ({people.filter((p) => p.role === 'DRIVER').length} conductores).</p>
        </section>

        <section className={card}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-extrabold">2. Análisis de pedidos</h2>
            <div className="flex flex-wrap items-center gap-2">
              {Object.values(REGIONS).map((r) => (
                <button key={r.id} aria-pressed={region === r.id} onClick={() => setRegion(r.id)} className={`h-9 rounded-full px-3 text-sm font-semibold ${region === r.id ? 'bg-gold-primary text-background' : 'border border-white/15 text-white/80'}`}>{r.name}</button>
              ))}
              <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="h-9 rounded-full border border-white/15 bg-surface-2 px-3 text-sm" aria-label="Periodo">
                {[7, 14, 30, 60].map((d) => <option key={d} value={d}>Últimos {d} días</option>)}
              </select>
            </div>
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm text-text-secondary">
            <input type="checkbox" checked={hideQuick} onChange={(e) => setHideQuick(e.target.checked)} /> Ocultar pedidos cancelados en menos de 10 segundos (casi siempre pruebas o toques por error)
          </label>

          {!rep ? <p className="mt-4 text-sm text-text-secondary">{err ? `Error: ${err}` : 'Cargando…'}</p> : (
            <>
              <div className="mt-4 grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
                {[{ n: rep.total, l: 'pedidos' }, { n: rep.uniquePassengers, l: 'pasajeros distintos' }, { n: rep.unservedCount, l: 'sin conductor' }, { n: rep.waitMedianS == null ? '—' : `${rep.waitMedianS} s`, l: 'esperaron antes de cancelar' }].map((x) => (
                  <div key={x.l} className="rounded-xl border border-white/10 px-2 py-3"><p className="font-display text-2xl font-extrabold tabular-nums text-gold-primary">{x.n}</p><p className="text-xs text-text-secondary">{x.l}</p></div>
                ))}
              </div>
              {rep.quickHidden > 0 && <p className="mt-2 text-xs text-text-secondary">Se ocultaron {rep.quickHidden} pedidos cancelados en menos de 10 s.</p>}
              <p className="mt-3 text-sm">{rep.peak.length ? <>Horas pico de pedidos: <b className="text-gold-light">{peakText}</b> (hora de Bolivia).</> : 'Todavía no hay pedidos en este periodo.'}</p>

              <div className="mt-3 flex h-28 items-end gap-[3px]" role="img" aria-label="Pedidos por hora del día">
                {rep.byHour.map((x) => (
                  <div key={x.h} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${hh(x.h)}: ${x.requests} pedidos, ${x.unserved} sin conductor`}>
                    <div className="w-full rounded-t bg-rose-400/80" style={{ height: `${(x.unserved / max) * 100}%`, minHeight: x.unserved ? 2 : 0 }} />
                    <div className="w-full bg-gold-primary/80" style={{ height: `${((x.requests - x.unserved) / max) * 100}%`, minHeight: x.requests - x.unserved ? 2 : 0 }} />
                  </div>
                ))}
              </div>
              <div className="mt-1 flex justify-between text-[10px] tabular-nums text-text-secondary"><span>00h</span><span>06h</span><span>12h</span><span>18h</span><span>23h</span></div>
              <p className="mt-1 text-xs text-text-secondary"><span className="text-rose-300">■</span> sin conductor · <span className="text-gold-primary">■</span> con conductor</p>

              <div className="mt-5 grid gap-5 sm:grid-cols-2">
                <div>
                  <h3 className="font-bold">A dónde van</h3>
                  <ul className="mt-1 space-y-1 text-sm">{rep.topDestinations.map((d) => <li key={d.name} className="flex justify-between gap-3"><span className="min-w-0 break-words">{d.name}</span><b className="tabular-nums">{d.count}</b></li>)}</ul>
                </div>
                <div>
                  <h3 className="font-bold">De dónde piden (zonas de ~300 m)</h3>
                  <ul className="mt-1 space-y-1 text-sm">{rep.topZones.map((z) => (
                    <li key={`${z.lat},${z.lng}`} className="flex items-center justify-between gap-3">
                      <a href={`https://www.google.com/maps?q=${z.lat},${z.lng}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-gold-light underline"><MapPin className="h-3.5 w-3.5" aria-hidden /> Ver en el mapa</a>
                      <b className="tabular-nums">{z.n} {z.n === 1 ? 'pedido' : 'pedidos'}</b>
                    </li>))}</ul>
                  <h3 className="mt-4 font-bold">Qué vehículo piden</h3>
                  <p className="text-sm">{Object.entries(rep.services).map(([k, n]) => `${SERVICE[k] || k}: ${n}`).join(' · ') || '—'}</p>
                </div>
              </div>

              <h3 className="mt-6 font-bold">Se quedaron sin conductor ({rep.passengers.length} {rep.passengers.length === 1 ? 'persona' : 'personas'})</h3>
              <p className="text-xs text-text-secondary">Solo quienes no consiguieron otro viaje después. «Aviso» = tiene notificaciones activadas; si no, escríbele por WhatsApp.</p>
              {rep.passengers.length === 0 ? <p className="py-3 text-sm text-text-secondary">Nadie en este periodo.</p> : (
                <ul className="mt-2 divide-y divide-white/10 rounded-xl border border-white/10">
                  {rep.passengers.map((p) => {
                    const link = waLink(p.phone, p.name);
                    return (
                      <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm">
                        <span className="min-w-0 break-words"><b>{p.name}</b> <span className="text-text-secondary">· {p.count} {p.count === 1 ? 'pedido' : 'pedidos'} · último {fmtAgo(p.last)}{p.lastDest ? ` → ${p.lastDest}` : ''} · {p.hasPush ? <span className="text-emerald-300">con aviso</span> : <span className="text-amber-300">sin aviso</span>}</span></span>
                        {link && <a href={link} target="_blank" rel="noopener noreferrer" className={`${btn} shrink-0 bg-emerald-500 text-background`}><MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp</a>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </section>

        <section className={card}>
          <h2 className="font-display text-lg font-extrabold">3. Mandar un aviso al celular</h2>
          <p className="text-sm text-text-secondary">Llega a quien activó avisos, con la app cerrada. Elige un mensaje listo, cámbialo si quieres y envíalo.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={templates.peak} disabled={!rep} className={`${btn} border border-white/15 text-white/90`}>Conductores: horas pico y pasajeros perdidos</button>
            <button onClick={templates.back} disabled={!rep} className={`${btn} border border-white/15 text-white/90`}>Pasajeros sin viaje: «ya hay conductores»</button>
            <button onClick={templates.free} className={`${btn} border border-white/15 text-white/90`}>Mensaje libre</button>
          </div>
          <div className="mt-4 grid gap-3">
            <label className="block"><span className="mb-1 block text-sm font-semibold">Para quién</span>
              <select value={audience} onChange={(e) => setAudience(e.target.value as typeof audience)} className={input}>
                <option value="drivers">Todos los conductores</option>
                <option value="passengers">Todos los pasajeros</option>
                <option value="list">Los pasajeros que se quedaron sin viaje ({unservedReachable.length} con aviso de {rep?.passengers.length ?? 0})</option>
              </select></label>
            <label className="block"><span className="mb-1 block text-sm font-semibold">Título ({title.length}/60)</span><input className={input} maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
            <label className="block"><span className="mb-1 block text-sm font-semibold">Mensaje ({body.length}/180)</span><textarea className={input} rows={3} maxLength={180} value={body} onChange={(e) => setBody(e.target.value)} /></label>
          </div>
          <button disabled={busy || !title.trim() || !body.trim() || (audience === 'list' && unservedReachable.length === 0)} className={`${btn} mt-4 bg-gold-primary text-background`}
            onClick={() => send({ audience, title, body, ...(audience === 'list' ? { userIds: unservedReachable } : {}) }, `¿Enviar este aviso a ${audience === 'drivers' ? 'todos los conductores' : audience === 'passengers' ? 'todos los pasajeros' : 'los pasajeros sin viaje'}?`)}>
            <Send className="h-4 w-4" aria-hidden /> Enviar aviso
          </button>
          <p className="mt-2 text-xs text-text-secondary">Máximo un envío cada 3 minutos por grupo. Quedan registrados.</p>
        </section>
      </div>
    </div>
  );
}
