'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { BellRing, Clock, Store } from 'lucide-react';
import { STATUS_LABEL, type OrderStatus } from '@/lib/delivery';
import { Switch, fmtBs, portalApi, type PortalRestaurant } from './ui';

interface PortalOrder {
  id: string; status: OrderStatus; createdAtMs: number; customer: string; subtotal: number; note: string; paymentMethod: string; driverName: string;
  items: { name: string; qty: number; optionsLabel: string; notes: string }[];
}

const ago = (ms: number) => {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  return m < 1 ? 'ahora' : m < 60 ? `hace ${m} min` : `hace ${Math.floor(m / 60)} h`;
};

/** Sonido corto de aviso (Web Audio, sin archivos). Puede quedar mudo si el teléfono aún no permitió audio. */
function beep() {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new Ctx();
    [660, 880].forEach((f, i) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.22);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.22 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.22 + 0.2);
      o.start(ctx.currentTime + i * 0.22); o.stop(ctx.currentTime + i * 0.22 + 0.22);
    });
    setTimeout(() => ctx.close(), 900);
  } catch { /* sin sonido */ }
}

function OrderCard({ o }: { o: PortalOrder }) {
  const tone = o.status === 'PLACED' ? 'border-gold-primary/40 bg-gold-primary/[0.07]' : 'border-white/10 bg-surface-2';
  const line = o.status === 'PLACED' ? 'Estamos buscando un repartidor. Ve preparando.'
    : o.status === 'ACCEPTED' ? `${o.driverName || 'El repartidor'} viene a recogerlo.`
    : o.status === 'PICKED_UP' ? `${o.driverName || 'El repartidor'} ya salió con el pedido.`
    : o.status === 'DELIVERED' ? 'Entregado.' : 'Cancelado.';
  return (
    <div className={`rounded-2xl border p-4 ${tone}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[17px] font-bold text-white">{o.customer || 'Cliente'}</span>
        <span className="flex items-center gap-1 text-sm text-text-secondary"><Clock className="h-4 w-4" aria-hidden /> {ago(o.createdAtMs)}</span>
      </div>
      <ul className="mt-2 space-y-1.5">
        {o.items.map((i, k) => (
          <li key={k} className="text-[16px] text-white">
            <b className="text-gold-light">{i.qty}×</b> {i.name}
            {i.optionsLabel && <span className="block pl-6 text-sm text-text-secondary">{i.optionsLabel}</span>}
            {i.notes && <span className="block pl-6 text-sm text-gold-light">“{i.notes}”</span>}
          </li>
        ))}
      </ul>
      {o.note && <p className="mt-2 rounded-lg bg-white/5 px-3 py-2 text-sm text-white/85">Nota: {o.note}</p>}
      <div className="mt-3 flex items-center justify-between text-[15px]">
        <span className="font-semibold text-white">{STATUS_LABEL[o.status]}</span>
        <span className="text-white/80">{fmtBs(o.subtotal)} · {o.paymentMethod === 'QR' ? 'QR' : 'Efectivo'}</span>
      </div>
      <p className="mt-1 text-sm text-text-secondary">{line}</p>
    </div>
  );
}

export function HomeTab({ restaurant: r, onChanged, onAuthLost }: { restaurant: PortalRestaurant; onChanged: () => Promise<void>; onAuthLost: () => void }) {
  const [active, setActive] = useState<PortalOrder[]>([]);
  const [done, setDone] = useState<PortalOrder[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const seen = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    try {
      const j = await portalApi('/api/restaurant/report?view=orders');
      if (!j.ok) return;
      const ids = new Set<string>((j.active as PortalOrder[]).map((o) => o.id));
      // Primera carga: no suena. Después: suena si llegó un pedido nuevo.
      if (seen.current && [...ids].some((id) => !seen.current!.has(id))) beep();
      seen.current = ids;
      setActive(j.active); setDone(j.today); setLoaded(true);
    } catch { onAuthLost(); }
  }, [onAuthLost]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- primera carga y refresco cada 12 s
    void load();
    const t = setInterval(() => { if (!document.hidden) void load(); }, 12_000);
    return () => clearInterval(t);
  }, [load]);

  const toggle = async (open: boolean) => {
    setBusy(true);
    await portalApi('/api/restaurant/me', { action: 'setOpen', open });
    await onChanged();
    setBusy(false);
  };

  const delivered = done.filter((o) => o.status === 'DELIVERED');
  const salesToday = delivered.reduce((t, o) => t + o.subtotal, 0);

  return (
    <div className="space-y-6">
      <section className={`rounded-3xl border-2 p-5 ${r.open ? 'border-emerald-400/40 bg-emerald-400/[0.08]' : 'border-white/12 bg-surface-2'}`}>
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-text-secondary">Tu negocio está</p>
            <p className={`font-display text-3xl font-bold ${r.open ? 'text-emerald-300' : 'text-white'}`}>{r.open ? 'ABIERTO' : 'CERRADO'}</p>
          </div>
          <div className={busy ? 'opacity-50' : ''}><Switch on={!!r.open} onChange={toggle} label="Negocio abierto" /></div>
        </div>
        <p className="mt-3 text-[15px] text-text-secondary">{r.open ? 'Los clientes pueden hacerte pedidos ahora.' : 'Los clientes ven tu negocio pero no pueden pedirte. Ábrelo cuando estés listo para atender.'}</p>
      </section>

      <section>
        <h2 className="mb-3 flex items-center gap-2 font-display text-xl font-bold text-white"><BellRing className="h-5 w-5 text-gold-primary" aria-hidden /> Pedidos en curso</h2>
        {!loaded ? <p className="text-text-secondary">Cargando…</p> : active.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/12 p-6 text-center">
            <Store className="mx-auto mb-2 h-8 w-8 text-text-secondary" aria-hidden />
            <p className="text-[16px] font-semibold text-white">No hay pedidos por ahora</p>
            <p className="mt-1 text-sm text-text-secondary">Cuando llegue uno, aparece aquí y suena un aviso. Deja esta pantalla abierta mientras atiendes.</p>
          </div>
        ) : <div className="space-y-3">{active.map((o) => <OrderCard key={o.id} o={o} />)}</div>}
      </section>

      <section>
        <h2 className="mb-3 font-display text-xl font-bold text-white">Hoy</h2>
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-surface-2 p-4"><p className="text-sm text-text-secondary">Vendiste</p><p className="font-display text-2xl font-bold text-gold-light">{fmtBs(salesToday)}</p></div>
          <div className="rounded-2xl bg-surface-2 p-4"><p className="text-sm text-text-secondary">Pedidos entregados</p><p className="font-display text-2xl font-bold text-white">{delivered.length}</p></div>
        </div>
        {done.length > 0 && (
          <div className="mt-3 space-y-2">
            {done.map((o) => (
              <div key={o.id} className="flex items-center justify-between rounded-xl bg-white/[0.04] px-4 py-3 text-[15px]">
                <span className="min-w-0 truncate text-white">{o.customer || 'Cliente'} · {o.items.reduce((t, i) => t + i.qty, 0)} prod.</span>
                <span className={o.status === 'DELIVERED' ? 'text-emerald-300' : 'text-rose-300'}>{o.status === 'DELIVERED' ? fmtBs(o.subtotal) : 'Cancelado'}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
