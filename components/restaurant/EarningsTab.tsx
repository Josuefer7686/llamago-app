'use client';

import { useEffect, useState } from 'react';
import { Eye, Heart, MousePointerClick } from 'lucide-react';
import { fmtBs, portalApi } from './ui';

interface Report {
  days: number;
  today: { sales: number; orders: number };
  range: { sales: number; orders: number; avg: number; cancelled: number };
  total: { sales: number; orders: number };
  byDay: { day: string; sales: number; orders: number }[];
  top: { name: string; qty: number; sales: number }[];
  ads: { views: number; clicks: number; adOrders: number };
}

const dm = (k: string) => `${k.slice(6, 8)}/${k.slice(4, 6)}`;

export function EarningsTab({ onAuthLost }: { onAuthLost: () => void }) {
  const [days, setDays] = useState(7);
  const [rep, setRep] = useState<Report | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- vuelve a cargar al cambiar el periodo
    setRep(null); setFailed(false);
    portalApi(`/api/restaurant/report?days=${days}`)
      .then((j) => { if (!live) return; if (j.ok) setRep(j); else setFailed(true); })
      .catch(() => { if (live) onAuthLost(); });
    return () => { live = false; };
  }, [days, onAuthLost]);

  const max = Math.max(1, ...(rep?.byDay.map((d) => d.sales) || [0]));

  return (
    <div className="space-y-6">
      <h2 className="font-display text-2xl font-bold text-white">Tus ganancias</h2>
      <div className="grid grid-cols-3 gap-2" role="tablist" aria-label="Periodo">
        {[7, 30, 90].map((d) => (
          <button key={d} role="tab" aria-selected={days === d} onClick={() => setDays(d)}
            className={`h-12 rounded-xl text-[15px] font-bold ${days === d ? 'bg-gold-primary text-black' : 'bg-surface-2 text-white/85'}`}>{d} días</button>
        ))}
      </div>
      {failed && <p className="text-rose-300">No pudimos cargar el informe. Intenta de nuevo.</p>}
      {!rep && !failed && <p className="text-text-secondary">Cargando…</p>}
      {rep && (
        <>
          <section className="rounded-3xl border border-gold-primary/30 bg-gradient-to-br from-gold-primary/15 to-transparent p-5">
            <p className="flex items-center gap-2 text-[15px] font-semibold text-gold-light"><Heart className="h-4 w-4" aria-hidden /> Generaste con LlamaGO (últimos {rep.days} días)</p>
            <p className="mt-1 font-display text-4xl font-bold text-white">{fmtBs(rep.range.sales)}</p>
            <p className="mt-1 text-[15px] text-white/80">{rep.range.orders} {rep.range.orders === 1 ? 'pedido entregado' : 'pedidos entregados'}{rep.range.orders > 0 && <> · promedio {fmtBs(Math.round(rep.range.avg * 10) / 10)}</>}</p>
            <p className="mt-3 rounded-xl bg-black/25 px-3 py-2 text-sm text-white/85">LlamaGO no te cobra comisión: el 100 % de esto es tuyo. El envío es aparte, lo paga el cliente al repartidor.</p>
          </section>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-surface-2 p-4"><p className="text-sm text-text-secondary">Hoy</p><p className="font-display text-2xl font-bold text-white">{fmtBs(rep.today.sales)}</p><p className="text-sm text-text-secondary">{rep.today.orders} pedidos</p></div>
            <div className="rounded-2xl bg-surface-2 p-4"><p className="text-sm text-text-secondary">Desde que te uniste</p><p className="font-display text-2xl font-bold text-white">{fmtBs(rep.total.sales)}</p><p className="text-sm text-text-secondary">{rep.total.orders} pedidos</p></div>
          </div>

          <section className="rounded-2xl bg-surface-2 p-4">
            <h3 className="mb-3 text-[16px] font-bold text-white">Ventas por día</h3>
            {rep.range.orders === 0 ? <p className="text-[15px] text-text-secondary">Todavía no hay ventas en este periodo. Cuando entregues pedidos, aparecen aquí.</p> : (
              <div className="flex h-36 items-end gap-1" role="img" aria-label="Gráfico de ventas por día">
                {rep.byDay.map((d) => (
                  <div key={d.day} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${dm(d.day)}: ${fmtBs(d.sales)}`}>
                    <div className="w-full rounded-t bg-gold-primary" style={{ height: `${Math.max(d.sales ? 4 : 1, (d.sales / max) * 100)}%`, opacity: d.sales ? 1 : 0.2 }} />
                    {rep.days <= 7 && <span className="text-[11px] text-text-secondary">{dm(d.day)}</span>}
                  </div>
                ))}
              </div>
            )}
          </section>

          {rep.top.length > 0 && (
            <section className="rounded-2xl bg-surface-2 p-4">
              <h3 className="mb-3 text-[16px] font-bold text-white">Lo más vendido</h3>
              <ol className="space-y-2.5">
                {rep.top.map((t, i) => (
                  <li key={t.name + i} className="flex items-center gap-3 text-[15px]">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gold-primary/15 font-bold text-gold-light">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate text-white">{t.name}</span>
                    <span className="shrink-0 text-text-secondary">{t.qty} vend. · {fmtBs(t.sales)}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section className="rounded-2xl bg-surface-2 p-4">
            <h3 className="mb-3 text-[16px] font-bold text-white">Cuánta gente te vio</h3>
            <div className="grid grid-cols-2 gap-3 text-[15px]">
              <p className="flex items-center gap-2 text-white"><Eye className="h-5 w-5 text-sky-300" aria-hidden /> <b>{rep.ads.views}</b> vieron tu anuncio</p>
              <p className="flex items-center gap-2 text-white"><MousePointerClick className="h-5 w-5 text-emerald-300" aria-hidden /> <b>{rep.ads.clicks}</b> entraron a tu menú</p>
            </div>
            <p className="mt-2 text-sm text-text-secondary">Estos números cuentan solo las veces que apareciste como anuncio (ver la pestaña Publicidad).{rep.ads.adOrders > 0 && ` ${rep.ads.adOrders} pedidos vinieron de un anuncio.`}</p>
          </section>
          {rep.range.cancelled > 0 && <p className="text-sm text-text-secondary">{rep.range.cancelled} pedidos cancelados en este periodo (no cuentan en tus ventas).</p>}
        </>
      )}
    </div>
  );
}
