'use client';

import { useCallback, useEffect, useState } from 'react';
import { Tag } from 'lucide-react';
import { fmtBs, mergeFares, pickupFee, priceFor, type FareVehicle, type FaresConfig } from '@/lib/fares';

const input = 'h-11 w-full rounded-xl border border-white/10 bg-surface-2 px-3 text-[15px] outline-none focus:border-gold-primary/60';
const btn = 'inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-50';

const VEHICLES: { id: FareVehicle; label: string }[] = [
  { id: 'MOTOTAXI', label: 'Mototaxi' },
  { id: 'TAXI_AUTO', label: 'Taxi auto' },
  { id: 'MOTOCAR', label: 'Motocar' },
];

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-text-secondary">{hint}</span>}
    </label>
  );
}

function Toggle({ on, onClick, labels }: { on: boolean; onClick: () => void; labels: [string, string] }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={`${btn} ${on ? 'bg-emerald-500 text-background' : 'border border-white/15 text-white/80'}`}>
      {on ? labels[0] : labels[1]}
    </button>
  );
}

/** Panel: tarifas de cada vehículo, recojo lejano y multa por cancelar tarde. */
export function FaresManager({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [cfg, setCfg] = useState<FaresConfig | null>(null);
  const [defaults, setDefaults] = useState<FaresConfig | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/fares', { cache: 'no-store' });
      if (r.status === 401) return onUnauthorized();
      const j = await r.json();
      if (!j.ok) throw new Error(j.error);
      setCfg(mergeFares(j.config)); setDefaults(mergeFares(j.defaults));
    } catch (e: any) { setMsg(`Error: ${e?.message || 'No se pudo cargar.'}`); }
  }, [onUnauthorized]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
  useEffect(() => { void load(); }, [load]);

  const save = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true); setMsg('');
    try {
      const r = await fetch('/api/admin/fares', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (r.status === 401) return onUnauthorized();
      const j = await r.json();
      if (!j.ok) throw new Error(j.error);
      setCfg(mergeFares(j.config)); setMsg(ok);
    } catch (e: any) { setMsg(`Error: ${e?.message || 'No se pudo guardar.'}`); }
    finally { setBusy(false); }
  };

  if (!cfg) return <p className="text-text-secondary">{msg || 'Cargando…'}</p>;

  const n = (v: string) => (v === '' ? 0 : Number(v.replace(',', '.')));
  const setTariff = (v: FareVehicle, k: 'start' | 'perKm' | 'min', val: number) =>
    setCfg({ ...cfg, tariffs: { ...cfg.tariffs, [v]: { ...cfg.tariffs[v], [k]: val } } });
  const setPickup = (k: keyof FaresConfig['pickup'], val: number | boolean) => setCfg({ ...cfg, pickup: { ...cfg.pickup, [k]: val } });
  const setCancel = (k: keyof FaresConfig['cancel'], val: number | boolean) => setCfg({ ...cfg, cancel: { ...cfg.cancel, [k]: val } });

  return (
    <div className="min-w-0 max-w-5xl">
      <header className="mb-5">
        <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold"><Tag className="h-6 w-6 text-gold-primary" /> Tarifas</h1>
        <p className="mt-1 text-[15px] text-text-secondary">
          Aquí cambias lo que cuesta cada viaje. Los teléfonos se actualizan solos en unos minutos. Los viajes que ya se pidieron no cambian de precio.
        </p>
      </header>

      {msg && <p role="status" className={`mb-4 rounded-xl border px-4 py-2.5 text-sm ${msg.startsWith('Error') ? 'border-rose-400/30 text-rose-300' : 'border-emerald-400/30 text-emerald-300'}`}>{msg}</p>}

      <div className="space-y-6">
        <section className="rounded-2xl border border-white/10 bg-surface p-5">
          <h2 className="font-display text-lg font-extrabold">Precio del viaje</h2>
          <p className="text-sm text-text-secondary">Precio = entrada + Bs por km de calle, redondeado a Bs entero, y nunca menos que el mínimo. Lluvia y noche se suman aparte.</p>
          <div className="mt-4 space-y-5">
            {VEHICLES.map((v) => {
              const t = cfg.tariffs[v.id];
              return (
                <div key={v.id} className="rounded-xl border border-white/10 p-4">
                  <h3 className="font-bold">{v.label}</h3>
                  <div className="mt-3 grid gap-4 sm:grid-cols-3">
                    <Field label="Entrada (Bs)"><input type="number" min={0} step="0.5" inputMode="decimal" className={input} value={t.start} onChange={(e) => setTariff(v.id, 'start', n(e.target.value))} /></Field>
                    <Field label="Por cada km (Bs)"><input type="number" min={0} step="0.5" inputMode="decimal" className={input} value={t.perKm} onChange={(e) => setTariff(v.id, 'perKm', n(e.target.value))} /></Field>
                    <Field label="Mínimo (Bs)"><input type="number" min={1} step="1" inputMode="decimal" className={input} value={t.min} onChange={(e) => setTariff(v.id, 'min', n(e.target.value))} /></Field>
                  </div>
                  <p className="mt-3 text-sm tabular-nums text-text-secondary">
                    Ejemplos: 1 km = <b className="text-white">{fmtBs(priceFor(t, 1))}</b> · 2 km = <b className="text-white">{fmtBs(priceFor(t, 2))}</b> · 3 km = <b className="text-white">{fmtBs(priceFor(t, 3))}</b> · 5 km = <b className="text-white">{fmtBs(priceFor(t, 5))}</b>
                  </p>
                </div>
              );
            })}
            <div className="max-w-xs">
              <Field label="Remolcada (precio fijo, Bs)"><input type="number" min={1} inputMode="decimal" className={input} value={cfg.remolcada} onChange={(e) => setCfg({ ...cfg, remolcada: n(e.target.value) })} /></Field>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-gold-primary/30 bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-extrabold">Recojo lejano</h2>
              <p className="text-sm text-text-secondary">Si el conductor viene de lejos a buscar al pasajero, se suma al viaje. Va <b>entero al conductor</b>: LlamaGO no se queda con nada de esto.</p>
            </div>
            <Toggle on={cfg.pickup.enabled} onClick={() => setPickup('enabled', !cfg.pickup.enabled)} labels={['Activo ✓', 'Apagado']} />
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Field label="Km gratis" hint="Hasta aquí no se cobra recojo"><input type="number" min={0} step="0.5" inputMode="decimal" className={input} value={cfg.pickup.freeKm} onChange={(e) => setPickup('freeKm', n(e.target.value))} /></Field>
            <Field label="Bs por cada km extra"><input type="number" min={0} step="0.5" inputMode="decimal" className={input} value={cfg.pickup.perKm} onChange={(e) => setPickup('perKm', n(e.target.value))} /></Field>
            <Field label="Máximo (Bs)"><input type="number" min={0} step="0.5" inputMode="decimal" className={input} value={cfg.pickup.maxFee} onChange={(e) => setPickup('maxFee', n(e.target.value))} /></Field>
          </div>
          <p className="mt-3 text-sm tabular-nums text-text-secondary">
            Conductor a 1 km = <b className="text-white">{fmtBs(pickupFee(1, cfg.pickup))}</b> · 2 km = <b className="text-white">{fmtBs(pickupFee(2, cfg.pickup))}</b> · 3 km = <b className="text-white">{fmtBs(pickupFee(3, cfg.pickup))}</b> · 5 km = <b className="text-white">{fmtBs(pickupFee(5, cfg.pickup))}</b>
          </p>
        </section>

        <section className="rounded-2xl border border-white/10 bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-extrabold">Multa por cancelar tarde</h2>
              <p className="text-sm text-text-secondary">
                Si el pasajero cancela cuando el conductor ya venía en camino y avanzó un buen tramo, se le suma la multa a su próximo viaje y el conductor la recibe en su billetera al momento.
              </p>
            </div>
            <Toggle on={cfg.cancel.enabled} onClick={() => setCancel('enabled', !cfg.cancel.enabled)} labels={['Activa ✓', 'Apagada']} />
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Field label="Multa (Bs)"><input type="number" min={0} step="0.5" inputMode="decimal" className={input} value={cfg.cancel.fee} onChange={(e) => setCancel('fee', n(e.target.value))} /></Field>
            <Field label="Cancelar gratis los primeros (segundos)" hint="Después de aceptar"><input type="number" min={0} step="10" inputMode="numeric" className={input} value={cfg.cancel.graceSec} onChange={(e) => setCancel('graceSec', n(e.target.value))} /></Field>
            <Field label="Se multa si el conductor avanzó (km)" hint="O si ya llegó donde el pasajero"><input type="number" min={0} step="0.1" inputMode="decimal" className={input} value={cfg.cancel.minMoveKm} onChange={(e) => setCancel('minMoveKm', n(e.target.value))} /></Field>
          </div>
        </section>

        <div className="flex flex-wrap gap-3">
          <button disabled={busy} onClick={() => save({ config: cfg }, 'Tarifas guardadas ✓')} className={`${btn} bg-gold-primary text-background`}>Guardar tarifas</button>
          <button disabled={busy || !defaults} onClick={() => { if (window.confirm('¿Volver a las tarifas de fábrica?')) void save({ reset: true }, 'Tarifas de fábrica restauradas ✓'); }} className={`${btn} border border-white/15 text-white/80`}>Volver a las de fábrica</button>
        </div>
      </div>
    </div>
  );
}
