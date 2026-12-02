'use client';

import { useCallback, useEffect, useState } from 'react';
import { Gift, Pencil, Plus, Trash2, Trophy } from 'lucide-react';
import { MISSION_TYPE_LABEL, type MissionType, type RewardMission, type RewardsConfig } from '@/lib/rewards';
import { Chip } from './ui';

type DriverRow = { uid: string; name: string; code: string; points: number; level: string; referrals: { registered: number; completed: number; freeTripsEarned: number }; totalRides?: number; totalDeliveries?: number; updatedAtMs?: number };
type RefRow = { id: string; passengerName: string; driverName: string; driverId: string; status: 'REGISTERED' | 'COMPLETED' | 'REVOKED'; createdAtMs: number; completedAtMs?: number; freeTripsGiven?: number };
type PrizeRow = { id: string; uid: string; name: string; levelName: string; prize: string; status: 'PENDING' | 'DELIVERED'; createdAtMs: number; deliveredAtMs?: number | null };
type Data = { config: RewardsConfig; missions: RewardMission[]; drivers: DriverRow[]; referrals: RefRow[]; prizes: PrizeRow[] };

const input = 'h-11 w-full rounded-xl border border-white/10 bg-surface-2 px-3 text-[15px] outline-none focus:border-gold-primary/60';
const btn = 'inline-flex h-10 items-center justify-center gap-2 rounded-xl px-3.5 text-sm font-bold disabled:opacity-50';
const fmt = (ms?: number | null) => (ms ? new Date(ms).toLocaleString('es-BO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/La_Paz' }) : '—');
const dateInput = (ms: number | null) => (ms ? new Date(ms - 4 * 3600_000).toISOString().slice(0, 10) : '');
const fromDateInput = (v: string) => (v ? new Date(`${v}T23:59:59-04:00`).getTime() : null);

type Tab = 'campaign' | 'missions' | 'drivers' | 'referrals';

/** Panel: Centro de Recompensas de los conductores (campaña de invitados, misiones, niveles y premios). */
export function RewardsManager({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [tab, setTab] = useState<Tab>('campaign');
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/rewards', { cache: 'no-store' });
      if (r.status === 401) return onUnauthorized();
      const j = await r.json();
      if (!j.ok) throw new Error(j.error);
      setData(j); setErr('');
    } catch (e: any) { setErr(e?.message || 'No se pudo cargar.'); }
  }, [onUnauthorized]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
  useEffect(() => { void load(); }, [load]);

  const act = async (action: string, payload: Record<string, unknown>, ok = 'Guardado ✓') => {
    setBusy(true); setMsg('');
    try {
      const r = await fetch('/api/admin/rewards', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...payload }) });
      if (r.status === 401) { onUnauthorized(); return false; }
      const j = await r.json();
      if (!j.ok) throw new Error(j.error);
      setMsg(ok);
      await load();
      return true;
    } catch (e: any) { setMsg(`Error: ${e?.message || 'no se pudo guardar'}`); return false; } finally { setBusy(false); }
  };

  const pendingPrizes = data?.prizes.filter((p) => p.status === 'PENDING').length ?? 0;
  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: 'campaign', label: 'Campaña y niveles' },
    { id: 'missions', label: 'Misiones', badge: data?.missions.length },
    { id: 'drivers', label: 'Conductores y premios', badge: pendingPrizes || undefined },
    { id: 'referrals', label: 'Invitados', badge: data?.referrals.length },
  ];

  return (
    <div className="min-w-0 max-w-5xl">
      <header className="mb-5">
        <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold"><Trophy className="h-6 w-6 text-gold-primary" /> Recompensas de conductores</h1>
        <p className="mt-1 text-[15px] text-text-secondary">
          Cada conductor tiene su link. Si un pasajero nuevo se registra con él y hace su primer viaje, el conductor gana viajes sin comisión. Además: puntos, niveles con premios que entregas en persona y misiones semanales. Los pasajeros no ven nada de esto.
        </p>
      </header>

      <div className="no-scrollbar mb-5 flex gap-2 overflow-x-auto">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} aria-pressed={tab === t.id}
            className={`flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold ${tab === t.id ? 'bg-gold-primary text-background' : 'border border-white/10 text-white/80'}`}>
            {t.label}{typeof t.badge === 'number' && <span className={`rounded-full px-1.5 text-xs tabular-nums ${tab === t.id ? 'bg-background/20' : 'bg-white/10'}`}>{t.badge}</span>}
          </button>
        ))}
      </div>

      {msg && <p role="status" className={`mb-4 rounded-xl border px-4 py-2.5 text-sm ${msg.startsWith('Error') ? 'border-rose-400/30 text-rose-300' : 'border-emerald-400/30 text-emerald-300'}`}>{msg}</p>}
      {err && <p className="mb-4 text-sm text-rose-300">{err}</p>}
      {!data ? <p className="text-text-secondary">{err ? '' : 'Cargando…'}</p> : (
        <>
          {tab === 'campaign' && <CampaignTab key={JSON.stringify(data.config)} config={data.config} busy={busy} onSave={(config) => act('saveConfig', { config })} />}
          {tab === 'missions' && <MissionsTab missions={data.missions} busy={busy} act={act} />}
          {tab === 'drivers' && <DriversTab drivers={data.drivers} prizes={data.prizes} busy={busy} act={act} />}
          {tab === 'referrals' && <ReferralsTab rows={data.referrals} busy={busy} act={act} />}
        </>
      )}
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-text-secondary">{hint}</span>}
    </label>
  );
}

function CampaignTab({ config, busy, onSave }: { config: RewardsConfig; busy: boolean; onSave: (c: RewardsConfig) => void }) {
  const [c, setC] = useState(config);
  const ref = c.referral;
  const setRef = (k: keyof RewardsConfig['referral'], v: unknown) => setC({ ...c, referral: { ...ref, [k]: v } });
  const num = (v: string) => (v === '' ? 0 : Number(v));
  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-gold-primary/30 bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-extrabold">Invita pasajeros (misión principal)</h2>
            <p className="text-sm text-text-secondary">Viajes gratis para el conductor por cada pasajero nuevo que se registre con su link y haga su primer viaje.</p>
          </div>
          <button type="button" onClick={() => setRef('active', !ref.active)} aria-pressed={ref.active}
            className={`${btn} h-11 ${ref.active ? 'bg-emerald-500 text-background' : 'border border-white/15 text-white/80'}`}>
            {ref.active ? 'Activa ✓' : 'Pausada'}
          </button>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Field label="Viajes gratis por invitado"><input type="number" min={0} max={20} className={input} value={ref.freeTrips} onChange={(e) => setRef('freeTrips', num(e.target.value))} /></Field>
          <Field label="Puntos por invitado"><input type="number" min={0} className={input} value={ref.points} onChange={(e) => setRef('points', num(e.target.value))} /></Field>
          <Field label="Termina el" hint="Vacío = sin fecha de fin"><input type="date" className={input} value={dateInput(ref.endsAtMs)} onChange={(e) => setRef('endsAtMs', fromDateInput(e.target.value))} /></Field>
          <Field label="Precio mínimo del primer viaje (Bs)" hint="Viajes más baratos no cuentan (evita trampas)"><input type="number" min={0} className={input} value={ref.minTripBs} onChange={(e) => setRef('minTripBs', num(e.target.value))} /></Field>
          <Field label="Tope de invitados por conductor por día"><input type="number" min={1} className={input} value={ref.maxPerDay} onChange={(e) => setRef('maxPerDay', num(e.target.value))} /></Field>
        </div>
      </section>

      <section className="rounded-2xl border border-white/10 bg-surface p-5">
        <h2 className="font-display text-lg font-extrabold">Puntos</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <Field label="Puntos por viaje terminado"><input type="number" min={0} className={input} value={c.pointsPerRide} onChange={(e) => setC({ ...c, pointsPerRide: num(e.target.value) })} /></Field>
          <Field label="Puntos por entrega de delivery"><input type="number" min={0} className={input} value={c.pointsPerDelivery} onChange={(e) => setC({ ...c, pointsPerDelivery: num(e.target.value) })} /></Field>
        </div>
      </section>

      <section className="rounded-2xl border border-white/10 bg-surface p-5">
        <h2 className="font-display text-lg font-extrabold">Niveles y premios</h2>
        <p className="text-sm text-text-secondary">Al llegar a un nivel con premio, te aviso por Telegram y queda en «Conductores y premios» para marcarlo entregado.</p>
        <div className="mt-4 space-y-3">
          {c.levels.map((l, i) => (
            <div key={l.id} className="grid items-end gap-3 sm:grid-cols-[1fr_140px_2fr_auto]">
              <Field label={i === 0 ? 'Nombre' : ''}><input className={input} value={l.name} onChange={(e) => setC({ ...c, levels: c.levels.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} /></Field>
              <Field label={i === 0 ? 'Desde (pts)' : ''}><input type="number" min={0} disabled={i === 0} className={input} value={l.min} onChange={(e) => setC({ ...c, levels: c.levels.map((x, j) => (j === i ? { ...x, min: num(e.target.value) } : x)) })} /></Field>
              <Field label={i === 0 ? 'Premio (vacío = sin premio)' : ''}><input className={input} value={l.prize} placeholder="Ej. Vale de gasolina Bs 20" onChange={(e) => setC({ ...c, levels: c.levels.map((x, j) => (j === i ? { ...x, prize: e.target.value } : x)) })} /></Field>
              <button type="button" disabled={i === 0} aria-label={`Quitar nivel ${l.name}`} onClick={() => setC({ ...c, levels: c.levels.filter((_, j) => j !== i) })}
                className={`${btn} h-11 border border-white/10 text-text-secondary disabled:invisible`}><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
        {c.levels.length < 8 && (
          <button type="button" className={`${btn} mt-3 border border-white/15`}
            onClick={() => {
              const last = c.levels[c.levels.length - 1];
              setC({ ...c, levels: [...c.levels, { id: `N${Date.now().toString(36).toUpperCase()}`, name: 'Nuevo nivel', min: (last?.min || 0) + 5000, prize: '' }] });
            }}>
            <Plus className="h-4 w-4" /> Agregar nivel
          </button>
        )}
      </section>

      <div className="flex justify-end">
        <button disabled={busy} onClick={() => onSave(c)} className={`${btn} h-12 bg-gold-primary px-6 text-background`}>{busy ? 'Guardando…' : 'Guardar cambios'}</button>
      </div>
    </div>
  );
}

const EMPTY_MISSION: RewardMission = { id: '', title: '', description: '', type: 'RIDES', target: 10, period: 'WEEKLY', rewardFreeTrips: 1, rewardPoints: 0, active: true, order: 10 };

function MissionsTab({ missions, busy, act }: { missions: RewardMission[]; busy: boolean; act: (a: string, p: Record<string, unknown>, ok?: string) => Promise<boolean> }) {
  const [edit, setEdit] = useState<RewardMission | null>(null);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setEdit({ ...EMPTY_MISSION, order: missions.length + 1 })} className={`${btn} bg-gold-primary text-background`}><Plus className="h-4 w-4" /> Nueva misión</button>
        {missions.length === 0 && <button disabled={busy} onClick={() => act('seed', {}, 'Misiones de ejemplo cargadas ✓')} className={`${btn} border border-white/15`}>Cargar misiones de ejemplo</button>}
      </div>
      {missions.length === 0 && <p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-text-secondary">Aún no hay misiones. Carga las de ejemplo o crea una.</p>}
      <ul className="space-y-2">
        {missions.map((m) => (
          <li key={m.id} className={`flex flex-wrap items-center gap-3 rounded-2xl border bg-surface p-4 ${m.active ? 'border-white/10' : 'border-white/5 opacity-60'}`}>
            <div className="min-w-0 flex-1">
              <p className="font-bold">{m.title} {!m.active && <Chip>Inactiva</Chip>}</p>
              <p className="text-sm text-text-secondary">{MISSION_TYPE_LABEL[m.type]}: {m.target} · {m.period === 'WEEKLY' ? 'Semanal' : 'Una sola vez'}</p>
              <div className="mt-1.5 flex gap-1.5">
                {m.rewardFreeTrips > 0 && <Chip tone="warn">+{m.rewardFreeTrips} {m.rewardFreeTrips === 1 ? "viaje gratis" : "viajes gratis"}</Chip>}
                {m.rewardPoints > 0 && <Chip tone="info">+{m.rewardPoints} pts</Chip>}
              </div>
            </div>
            <button onClick={() => setEdit(m)} className={`${btn} border border-white/15`}><Pencil className="h-4 w-4" /> Editar</button>
            <button disabled={busy} onClick={() => act('saveMission', { mission: { ...m, active: !m.active } }, m.active ? 'Misión desactivada' : 'Misión activada')} className={`${btn} border border-white/15`}>{m.active ? 'Desactivar' : 'Activar'}</button>
            <button disabled={busy} onClick={() => { if (confirm(`¿Borrar la misión "${m.title}"?`)) void act('deleteMission', { id: m.id }, 'Misión borrada'); }} aria-label="Borrar" className={`${btn} border border-rose-400/30 text-rose-300`}><Trash2 className="h-4 w-4" /></button>
          </li>
        ))}
      </ul>

      {edit && (
        <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Misión">
          <form className="w-full max-w-lg space-y-4 rounded-2xl border border-white/10 bg-surface p-5"
            onSubmit={async (e) => { e.preventDefault(); if (await act('saveMission', { mission: edit }, 'Misión guardada ✓')) setEdit(null); }}>
            <h2 className="font-display text-lg font-extrabold">{edit.id ? 'Editar misión' : 'Nueva misión'}</h2>
            <Field label="Título"><input required maxLength={80} className={input} value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} placeholder="Ej. Completa 20 viajes esta semana" /></Field>
            <Field label="Descripción (opcional)"><input maxLength={160} className={input} value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Qué cuenta">
                <select className={input} value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value as MissionType })}>
                  {(Object.keys(MISSION_TYPE_LABEL) as MissionType[]).map((t) => <option key={t} value={t}>{MISSION_TYPE_LABEL[t]}</option>)}
                </select>
              </Field>
              <Field label="Meta (cantidad)"><input type="number" min={1} required className={input} value={edit.target} onChange={(e) => setEdit({ ...edit, target: Number(e.target.value) })} /></Field>
              <Field label="Se repite">
                <select className={input} value={edit.period} onChange={(e) => setEdit({ ...edit, period: e.target.value as RewardMission['period'] })}>
                  <option value="WEEKLY">Cada semana (se reinicia el lunes)</option>
                  <option value="ONCE">Una sola vez</option>
                </select>
              </Field>
              <Field label="Orden en la lista"><input type="number" min={0} className={input} value={edit.order} onChange={(e) => setEdit({ ...edit, order: Number(e.target.value) })} /></Field>
              <Field label="Premio: viajes gratis"><input type="number" min={0} max={50} className={input} value={edit.rewardFreeTrips} onChange={(e) => setEdit({ ...edit, rewardFreeTrips: Number(e.target.value) })} /></Field>
              <Field label="Premio: puntos"><input type="number" min={0} className={input} value={edit.rewardPoints} onChange={(e) => setEdit({ ...edit, rewardPoints: Number(e.target.value) })} /></Field>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} className="h-4 w-4 accent-[#FFC61A]" /> Activa (los conductores la ven)</label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEdit(null)} className={`${btn} h-11 border border-white/10`}>Cancelar</button>
              <button disabled={busy} className={`${btn} h-11 bg-gold-primary text-background`}>{busy ? 'Guardando…' : 'Guardar'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function DriversTab({ drivers, prizes, busy, act }: { drivers: DriverRow[]; prizes: PrizeRow[]; busy: boolean; act: (a: string, p: Record<string, unknown>, ok?: string) => Promise<boolean> }) {
  const pending = prizes.filter((p) => p.status === 'PENDING');
  const adjust = (d: DriverRow) => {
    const v = prompt(`Puntos para ${d.name || d.uid} (ej. 50 o -20):`);
    if (!v) return;
    const delta = Number(v);
    if (!Number.isFinite(delta) || !delta) return alert('Escribe un número.');
    const reason = prompt('Motivo (lo ve el conductor):', delta > 0 ? 'Buen servicio' : '') || '';
    void act('adjustPoints', { uid: d.uid, delta, reason }, 'Puntos actualizados ✓');
  };
  return (
    <div className="space-y-6">
      <section>
        <h2 className="mb-2 flex items-center gap-2 font-display text-lg font-extrabold"><Gift className="h-5 w-5 text-gold-primary" /> Premios por entregar ({pending.length})</h2>
        {pending.length === 0 ? <p className="text-sm text-text-secondary">Nada pendiente.</p> : (
          <ul className="space-y-2">
            {pending.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-gold-primary/30 bg-surface p-4">
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{p.name || p.uid.slice(0, 8)} · Nivel {p.levelName}</p>
                  <p className="text-sm text-gold-light">{p.prize}</p>
                  <p className="text-xs text-text-secondary">Desde {fmt(p.createdAtMs)}</p>
                </div>
                <button disabled={busy} onClick={() => act('prizeDelivered', { id: p.id }, 'Premio marcado como entregado ✓')} className={`${btn} bg-emerald-500 text-background`}>Marcar entregado</button>
              </li>
            ))}
          </ul>
        )}
        {prizes.some((p) => p.status === 'DELIVERED') && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-text-secondary">Premios ya entregados</summary>
            <ul className="mt-2 space-y-1">
              {prizes.filter((p) => p.status === 'DELIVERED').map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2">
                  <span>{p.name} · {p.prize} · {fmt(p.deliveredAtMs)}</span>
                  <button disabled={busy} onClick={() => act('prizeDelivered', { id: p.id, delivered: false }, 'Vuelto a pendiente')} className="text-xs text-text-secondary underline">Deshacer</button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section>
        <h2 className="mb-2 font-display text-lg font-extrabold">Ranking de conductores</h2>
        {drivers.length === 0 ? <p className="text-sm text-text-secondary">Aún ningún conductor abrió Recompensas ni hizo viajes.</p> : (
          <div className="overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-white/[0.03] text-xs text-text-secondary">
                <tr><th className="px-3 py-2.5">#</th><th className="px-3">Conductor</th><th className="px-3">Nivel</th><th className="px-3 text-right">Puntos</th><th className="px-3 text-right">Invitados</th><th className="px-3 text-right">Viajes ganados</th><th className="px-3 text-right">Viajes / entregas</th><th className="px-3" /></tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {drivers.map((d, i) => (
                  <tr key={d.uid}>
                    <td className="px-3 py-2.5 tabular-nums text-text-secondary">{i + 1}</td>
                    <td className="px-3"><span className="font-semibold">{d.name || d.uid.slice(0, 8)}</span> <span className="font-mono text-xs text-text-secondary">{d.code}</span></td>
                    <td className="px-3"><Chip tone="warn">{d.level}</Chip></td>
                    <td className="px-3 text-right font-bold tabular-nums">{d.points.toLocaleString('es-BO')}</td>
                    <td className="px-3 text-right tabular-nums">{d.referrals.completed} <span className="text-text-secondary">/ {d.referrals.registered}</span></td>
                    <td className="px-3 text-right tabular-nums">{d.referrals.freeTripsEarned}</td>
                    <td className="px-3 text-right tabular-nums">{d.totalRides || 0} / {d.totalDeliveries || 0}</td>
                    <td className="px-3 text-right"><button disabled={busy} onClick={() => adjust(d)} className="text-xs font-semibold text-gold-light underline">± puntos</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-text-secondary">Invitados: «ya viajaron / registrados».</p>
      </section>
    </div>
  );
}

const REF_STATUS: Record<RefRow['status'], { label: string; tone: 'good' | 'warn' | 'bad' }> = {
  REGISTERED: { label: 'Registrado, sin viaje', tone: 'warn' },
  COMPLETED: { label: 'Ya viajó ✓', tone: 'good' },
  REVOKED: { label: 'Anulado', tone: 'bad' },
};

function ReferralsTab({ rows, busy, act }: { rows: RefRow[]; busy: boolean; act: (a: string, p: Record<string, unknown>, ok?: string) => Promise<boolean> }) {
  if (!rows.length) return <p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-text-secondary">Aún nadie se registró con el link de un conductor.</p>;
  return (
    <div className="overflow-x-auto rounded-2xl border border-white/10">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="bg-white/[0.03] text-xs text-text-secondary">
          <tr><th className="px-3 py-2.5">Pasajero</th><th className="px-3">Invitado por</th><th className="px-3">Estado</th><th className="px-3">Registro</th><th className="px-3">Primer viaje</th><th className="px-3" /></tr>
        </thead>
        <tbody className="divide-y divide-white/[0.06]">
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="px-3 py-2.5 font-semibold">{r.passengerName || r.id.slice(0, 8)}</td>
              <td className="px-3">{r.driverName || r.driverId.slice(0, 8)}</td>
              <td className="px-3"><Chip tone={REF_STATUS[r.status].tone}>{REF_STATUS[r.status].label}</Chip></td>
              <td className="px-3 tabular-nums text-text-secondary">{fmt(r.createdAtMs)}</td>
              <td className="px-3 tabular-nums text-text-secondary">{fmt(r.completedAtMs)}</td>
              <td className="px-3 text-right">
                {r.status !== 'REVOKED' && (
                  <button disabled={busy}
                    onClick={() => { if (confirm(`¿Anular la invitación de ${r.passengerName}?${r.status === 'COMPLETED' ? ` Se le quitarán ${r.freeTripsGiven || 0} viajes gratis al conductor.` : ''}`)) void act('revokeReferral', { passengerId: r.id }, 'Invitación anulada'); }}
                    className="text-xs font-semibold text-rose-300 underline">Anular</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
