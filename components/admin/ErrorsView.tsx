'use client';

import { useCallback, useEffect, useState } from 'react';
import { fmtAgo, fmtDate } from './format';

interface Item {
  id: string; message: string; stack: string; source: string; extra: string; path: string; version: string; ua: string;
  online: boolean; screen: string; standalone: boolean; count: number; firstAtMs: number; lastAtMs: number;
  ctx: { role: string; tab: string; driverState: string; passengerState: string; region: string };
  crumbs: { t: number; k: string; m: string }[]; people: string[]; lastName: string;
}

const KIND: Record<string, string> = { tap: '👆', net: '📡', tab: '📑', log: '•' };
const device = (ua: string) => {
  const os = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'Otro';
  const br = /CriOS|Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : /Firefox/.test(ua) ? 'Firefox' : '';
  return `${os}${br ? ' · ' + br : ''}`;
};

/** Fallos que la app detecta y manda sola, con lo último que hizo la persona antes de que se rompiera. */
export function ErrorsView({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/errors', { cache: 'no-store' });
      if (r.status === 401) return onUnauthorized();
      const j = await r.json();
      if (!j.ok) throw new Error(j.error);
      setItems(j.items); setErr('');
    } catch (e: any) { setErr(e?.message || 'No se pudo cargar.'); }
  }, [onUnauthorized]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial y cada 20 s
    void load();
    const t = setInterval(() => { if (!document.hidden) void load(); }, 20_000);
    return () => clearInterval(t);
  }, [load]);

  const del = async (q: string) => {
    if (q === 'all=1' && !confirm('¿Borrar TODA la lista de errores?')) return;
    await fetch(`/api/admin/errors?${q}`, { method: 'DELETE' });
    void load();
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Errores de la app</h2>
          <p className="text-sm text-text-secondary">Cuando la app se rompe en un teléfono, se manda sola aquí. Los iguales se juntan y se cuentan.</p>
        </div>
        {items && items.length > 0 && <button onClick={() => del('all=1')} className="min-h-10 rounded-xl border border-white/15 px-4 text-sm font-bold text-white/80">Borrar todos</button>}
      </div>
      {err && <p className="mb-3 text-sm text-red-400">Error: {err}</p>}
      {!items ? <p className="text-sm text-text-secondary">Cargando…</p> : items.length === 0 ? (
        <p className="rounded-2xl bg-white/[0.04] p-5 text-sm text-text-secondary">Sin errores registrados 🎉. Aparecerán aquí solos si algo se rompe.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((it) => {
            const o = open === it.id;
            return (
              <li key={it.id} className="rounded-2xl border border-white/10 bg-white/[0.04]">
                <button type="button" onClick={() => setOpen(o ? null : it.id)} aria-expanded={o} className="flex w-full items-start gap-3 p-3 text-left">
                  <span className="mt-0.5 shrink-0 rounded-full bg-red-500/20 px-2 py-0.5 text-xs font-black text-red-300">×{it.count}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-sm font-bold text-white">{it.message}</span>
                    <span className="mt-0.5 block text-xs text-text-secondary">
                      {it.lastName} · {device(it.ua)} · {it.ctx.role === 'DRIVER' ? 'Conductor' : it.ctx.role === 'PASSENGER' ? 'Pasajero' : 'Sin rol'}{it.ctx.tab ? ` · pestaña ${it.ctx.tab}` : ''} · {fmtAgo(it.lastAtMs)}
                    </span>
                  </span>
                </button>
                {o && (
                  <div className="space-y-3 border-t border-white/10 p-3 text-xs">
                    <p className="text-text-secondary">
                      Primera vez: {fmtDate(it.firstAtMs, true)} · Última: {fmtDate(it.lastAtMs, true)} · App v{it.version} · pantalla {it.screen}{it.standalone ? ' · instalada' : ' · navegador'}{it.online ? '' : ' · SIN INTERNET'} · fuente: {it.source}
                    </p>
                    {it.people.length > 0 && <p className="text-text-secondary">Les pasó a: <span className="font-semibold text-white">{it.people.join(', ')}</span></p>}
                    {(it.ctx.driverState || it.ctx.passengerState) && <p className="text-text-secondary">Estado: {it.ctx.driverState || it.ctx.passengerState} · {it.ctx.region} · ruta {it.path}</p>}
                    {it.extra && <p className="text-text-secondary">{it.extra}</p>}
                    <div>
                      <p className="mb-1 font-bold text-white">Lo último que hizo (de más antiguo a más reciente)</p>
                      {it.crumbs.length === 0 ? <p className="text-text-secondary">Sin registro.</p> : (
                        <ol className="space-y-0.5">
                          {it.crumbs.map((c, i) => (
                            <li key={i} className="flex gap-2"><span className="w-12 shrink-0 text-text-secondary tabular-nums">{new Date(c.t).toLocaleTimeString('es-BO', { timeZone: 'America/La_Paz', hour12: false })}</span><span>{KIND[c.k] || '•'} {c.m}</span></li>
                          ))}
                        </ol>
                      )}
                    </div>
                    <details>
                      <summary className="cursor-pointer font-bold text-white">Detalle técnico</summary>
                      <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/40 p-2 text-[11px] text-white/70">{it.stack || '(sin detalle)'}</pre>
                    </details>
                    <button onClick={() => del(`id=${it.id}`)} className="min-h-10 rounded-xl bg-emerald-500/90 px-4 text-sm font-black text-background">Ya lo revisé (quitar)</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
