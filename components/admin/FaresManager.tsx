'use client';

import { useCallback, useEffect, useState } from 'react';
import { Tag } from 'lucide-react';
import { fmtBs, mergeFares, pickupFee, priceFor, TIER_ORDER, type TierId, type FareVehicle, type FaresConfig } from '@/lib/fares';
import { REGIONS, type RegionId } from '@/lib/regions';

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

/** Panel: tarifas de cada vehículo, y recojo lejano. */
export function FaresManager({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [cfg, setCfg] = useState<FaresConfig | null>(null);
  const [defaults, setDefaults] = useState<FaresConfig | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [region, setRegion] = useState<RegionId>('RIBERALTA');

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/admin/fares?region=${region}`, { cache: 'no-store' });
      if (r.status === 401) return onUnauthorized();
      const j = await r.json();
      if (!j.ok) throw new Error(j.error);
      setCfg(mergeFares(j.config, region)); setDefaults(mergeFares(j.defaults, region));
    } catch (e: any) { setMsg(`Error: ${e?.message || 'No se pudo cargar.'}`); }
  }, [onUnauthorized, region]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial y al cambiar de ciudad
  useEffect(() => { setCfg(null); void load(); }, [load]);

  const save = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true); setMsg('');
    try {
      const r = await fetch('/api/admin/fares', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, region }) });
      if (r.status === 401) return onUnauthorized();
      const j = await r.json();
      if (!j.ok) throw new Error(j.error);
      setCfg(mergeFares(j.config, region)); setMsg(ok);
    } catch (e: any) { setMsg(`Error: ${e?.message || 'No se pudo guardar.'}`); }
    finally { setBusy(false); }
  };

  const tabs = (
    <div role="tablist" aria-label="Ciudad" className="mb-5 flex gap-2">
      {Object.values(REGIONS).map((r) => (
        <button key={r.id} role="tab" aria-selected={region === r.id} onClick={() => { setMsg(''); setRegion(r.id); }}
          className={`${btn} ${region === r.id ? 'bg-gold-primary text-background' : 'border border-white/15 text-white/80'}`}>{r.name}</button>
      ))}
    </div>
  );
  if (!cfg) return <div>{tabs}<p className="text-text-secondary">{msg || 'Cargando…'}</p></div>;

  const n = (v: string) => (v === '' ? 0 : Number(v.replace(',', '.')));
  const byMin = cfg.mode === 'MIN';
  const setTariff = (v: FareVehicle, k: 'start' | 'perKm' | 'perMin' | 'min', val: number) =>
    setCfg({ ...cfg, tariffs: { ...cfg.tariffs, [v]: { ...cfg.tariffs[v], [k]: val } } });
  const setTier = (id: TierId, k: 'mult' | 'enabled', val: number | boolean) =>
    setCfg({ ...cfg, tiers: cfg.tiers && { ...cfg.tiers, [id]: { ...cfg.tiers[id], [k]: val } } });
  const setPickup = (k: keyof FaresConfig['pickup'], val: number | boolean) => setCfg({ ...cfg, pickup: { ...cfg.pickup, [k]: val } });
  const setErrand = (k: keyof FaresConfig['errands'], val: number) => setCfg({ ...cfg, errands: { ...cfg.errands, [k]: val } });

  return (
    <div className="min-w-0 max-w-5xl">
      {tabs}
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
          <p className="text-sm text-text-secondary">{byMin ? 'Esta ciudad cobra por MINUTOS: precio = entrada + Bs por minuto estimado del viaje (según los km de calle y la velocidad media), a Bs entero hacia arriba, y nunca menos que el mínimo.' : 'Precio = entrada + Bs por km de calle, redondeado a Bs entero hacia arriba, y nunca menos que el mínimo.'} Lluvia y noche se suman aparte.</p>
          {byMin && <div className="mt-3 max-w-xs"><Field label="Velocidad media de la ciudad (km/h)" hint="Sirve para estimar los minutos. Más bajo = viajes más caros."><input type="number" min={5} max={80} step="1" inputMode="numeric" className={input} value={cfg.speedKmh} onChange={(e) => setCfg({ ...cfg, speedKmh: n(e.target.value) })} /></Field></div>}
          <div className="mt-4 space-y-5">
            {VEHICLES.filter((v) => cfg.vehicles.includes(v.id)).map((v) => {
              const t = cfg.tariffs[v.id];
              return (
                <div key={v.id} className="rounded-xl border border-white/10 p-4">
                  <h3 className="font-bold">{v.label}</h3>
                  <div className="mt-3 grid gap-4 sm:grid-cols-3">
                    <Field label="Entrada (Bs)"><input type="number" min={0} step="0.5" inputMode="decimal" className={input} value={t.start} onChange={(e) => setTariff(v.id, 'start', n(e.target.value))} /></Field>
                    {byMin
                      ? <Field label="Por cada minuto (Bs)"><input type="number" min={0} step="0.05" inputMode="decimal" className={input} value={t.perMin ?? 0} onChange={(e) => setTariff(v.id, 'perMin', n(e.target.value))} /></Field>
                      : <Field label="Por cada km (Bs)"><input type="number" min={0} step="0.5" inputMode="decimal" className={input} value={t.perKm} onChange={(e) => setTariff(v.id, 'perKm', n(e.target.value))} /></Field>}
                    <Field label="Mínimo (Bs)"><input type="number" min={1} step="1" inputMode="decimal" className={input} value={t.min} onChange={(e) => setTariff(v.id, 'min', n(e.target.value))} /></Field>
                  </div>
                  <p className="mt-3 text-sm tabular-nums text-text-secondary">
                    {byMin ? (
                      <>Ejemplos: 5 min = <b className="text-white">{fmtBs(priceFor(t, 5 * cfg.speedKmh / 60, cfg))}</b> · 10 min = <b className="text-white">{fmtBs(priceFor(t, 10 * cfg.speedKmh / 60, cfg))}</b> · 15 min = <b className="text-white">{fmtBs(priceFor(t, 15 * cfg.speedKmh / 60, cfg))}</b> · 25 min = <b className="text-white">{fmtBs(priceFor(t, 25 * cfg.speedKmh / 60, cfg))}</b></>
                    ) : (
                      <>Ejemplos: 1 km = <b className="text-white">{fmtBs(priceFor(t, 1, cfg))}</b> · 2 km = <b className="text-white">{fmtBs(priceFor(t, 2, cfg))}</b> · 3 km = <b className="text-white">{fmtBs(priceFor(t, 3, cfg))}</b> · 5 km = <b className="text-white">{fmtBs(priceFor(t, 5, cfg))}</b></>
                    )}
                  </p>
                </div>
              );
            })}
            <div className="max-w-xs">
              <Field label="Remolcada (precio fijo, Bs)"><input type="number" min={1} inputMode="decimal" className={input} value={cfg.remolcada} onChange={(e) => setCfg({ ...cfg, remolcada: n(e.target.value) })} /></Field>
            </div>
          </div>
        </section>

        {cfg.tiers && (
          <section className="rounded-2xl border border-white/10 bg-surface p-5">
            <h2 className="font-display text-lg font-extrabold">Categorías del taxi auto</h2>
            <p className="text-sm text-text-secondary">El pasajero elige entre Ahorro, Estándar, Rápido, Confort y Premium. El precio es el del taxi auto × este multiplicador (1 = igual). Confort y Premium solo los ven los conductores que declararon un auto de esa categoría.</p>
            <div className="mt-4 space-y-3">
              {TIER_ORDER.map((id) => {
                const t = cfg.tiers![id];
                const base = cfg.tariffs.TAXI_AUTO;
                return (
                  <div key={id} className="grid items-end gap-3 rounded-xl border border-white/10 p-3 sm:grid-cols-[1fr_140px_auto]">
                    <div><b>{t.label}</b><p className="text-xs text-text-secondary">{t.desc}</p>
                      <p className="mt-1 text-xs tabular-nums text-text-secondary">Viaje de 15 min = <b className="text-white">{fmtBs(priceFor(base, 15 * cfg.speedKmh / 60, cfg, t.mult))}</b></p></div>
                    <Field label="Multiplicador"><input type="number" min={0.5} max={3} step="0.05" inputMode="decimal" className={input} value={t.mult} onChange={(e) => setTier(id, 'mult', n(e.target.value))} /></Field>
                    {id === 'STANDARD' ? <span className="pb-3 text-xs text-text-secondary">Siempre activa</span>
                      : <Toggle on={t.enabled} onClick={() => setTier(id, 'enabled', !t.enabled)} labels={['Activa ✓', 'Apagada']} />}
                  </div>
                );
              })}
            </div>
          </section>
        )}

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

        <section className="rounded-2xl border border-emerald-400/30 bg-surface p-5">
          <h2 className="font-display text-lg font-extrabold">Mandados (compras, pagos y favores)</h2>
          <p className="text-sm text-text-secondary">
            El cliente paga la <b>Base por QR directo al conductor</b> apenas acepta. Incluye distancia y minutos base; si tarda o recorre más, el taxímetro suma en tiempo real y se cobra la diferencia al entregar.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-4">
            <Field label="Base por adelantado (Bs)"><input type="number" min={5} step="1" inputMode="decimal" className={input} value={cfg.errands.baseBs} onChange={(e) => setErrand('baseBs', n(e.target.value))} /></Field>
            <Field label="Km incluidos en base"><input type="number" min={0} step="0.5" inputMode="decimal" className={input} value={cfg.errands.includedKm} onChange={(e) => setErrand('includedKm', n(e.target.value))} /></Field>
            <Field label="Bs por cada km extra"><input type="number" min={0} step="0.5" inputMode="decimal" className={input} value={cfg.errands.perKmExtraBs} onChange={(e) => setErrand('perKmExtraBs', n(e.target.value))} /></Field>
            <Field label="Comisión LlamaGO (Bs)"><input type="number" min={0} step="0.5" inputMode="decimal" className={input} value={cfg.errands.commissionBs} onChange={(e) => setErrand('commissionBs', n(e.target.value))} /></Field>
            <Field label="Min gratis en lugar"><input type="number" min={0} step="1" inputMode="numeric" className={input} value={cfg.errands.freeWaitMin} onChange={(e) => setErrand('freeWaitMin', n(e.target.value))} /></Field>
            <Field label="Bs por min extra de espera"><input type="number" min={0} step="0.1" inputMode="decimal" className={input} value={cfg.errands.waitPerMinBs} onChange={(e) => setErrand('waitPerMinBs', n(e.target.value))} /></Field>
            <Field label="Tope máx. espera (Bs)"><input type="number" min={0} step="1" inputMode="decimal" className={input} value={cfg.errands.maxWaitFeeBs} onChange={(e) => setErrand('maxWaitFeeBs', n(e.target.value))} /></Field>
          </div>
          <p className="mt-3 text-sm tabular-nums text-text-secondary">
            Ejemplo: {cfg.errands.includedKm} km y {cfg.errands.freeWaitMin} min = <b className="text-white">{fmtBs(cfg.errands.baseBs)}</b> · 4 km y 10 min espera = <b className="text-white">{fmtBs(cfg.errands.baseBs + Math.max(0, 4 - cfg.errands.includedKm) * cfg.errands.perKmExtraBs + Math.max(0, 10 - cfg.errands.freeWaitMin) * cfg.errands.waitPerMinBs)}</b>
          </p>
        </section>


        <div className="flex flex-wrap gap-3">
          <button disabled={busy} onClick={() => save({ config: cfg }, 'Tarifas guardadas ✓')} className={`${btn} bg-gold-primary text-background`}>Guardar tarifas</button>
          <button disabled={busy || !defaults} onClick={() => { if (window.confirm('¿Volver a las tarifas de fábrica?')) void save({ reset: true }, 'Tarifas de fábrica restauradas ✓'); }} className={`${btn} border border-white/15 text-white/80`}>Volver a las de fábrica</button>
        </div>
      </div>
    </div>
  );
}
