'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Globe, RefreshCw, Smartphone } from 'lucide-react';
import { fmtAgo, roleLabel } from './format';

type BucketKey = 'apkLatest' | 'apkOld' | 'web';

interface BucketStats {
  total: number;
  drivers: number;
  passengers: number;
  onlineNow: number;
}

interface UserRow {
  id: string;
  name: string;
  phone: string;
  role: 'DRIVER' | 'PASSENGER';
  appVersion: string;
  lastSeenAt: number | null;
  onlineNow: boolean;
}

interface AppStatsData {
  at: number;
  latestVersionName: string;
  latestVersionCode: number;
  totalUsers: number;
  counts: Record<BucketKey, BucketStats>;
  lists: Record<BucketKey, UserRow[]>;
}

/**
 * Muestra cuántos usuarios usan la APK en su última versión, cuántos siguen en
 * versiones anteriores y cuántos entran desde la Web, con lista desplegable.
 */
export function AppVersionsCard({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [data, setData] = useState<AppStatsData | null>(null);
  const [err, setErr] = useState('');
  const [openTab, setOpenTab] = useState<BucketKey | null>(null);
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'DRIVER' | 'PASSENGER'>('ALL');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const r = await fetch('/api/admin/app-stats', { cache: 'no-store' });
      if (r.status === 401) return onUnauthorized();
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || 'No se pudo cargar.');
      setData(j);
      setErr('');
    } catch (e: any) {
      setErr(e?.message || 'Error al leer versiones de la app.');
    } finally {
      setRefreshing(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial y refresco cada 30 s
    void load();
    const t = setInterval(() => { if (!document.hidden) void load(); }, 30_000);
    return () => clearInterval(t);
  }, [load]);

  const toggleTab = (k: BucketKey) => setOpenTab((prev) => (prev === k ? null : k));

  const latest = data?.counts.apkLatest;
  const old = data?.counts.apkOld;
  const web = data?.counts.web;
  const total = Math.max(1, data?.totalUsers || 0);
  const pctLatest = latest ? Math.round((latest.total / total) * 100) : 0;
  const pctOld = old ? Math.round((old.total / total) * 100) : 0;
  const pctWeb = web ? Math.max(0, 100 - pctLatest - pctOld) : 0;

  const activeRows = openTab && data
    ? data.lists[openTab].filter((u) => roleFilter === 'ALL' || u.role === roleFilter)
    : [];

  return (
    <section className="mb-8 max-w-3xl rounded-2xl border border-white/10 bg-surface p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold text-white">
            Versiones de la app y Web
          </h2>
          <p className="text-sm text-text-secondary">
            Quiénes ya tienen la APK {data ? `v${data.latestVersionName}` : 'última'}, quiénes siguen en una APK anterior y quiénes entran por navegador.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={refreshing}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-xs font-semibold text-white/80 transition-colors hover:bg-white/[0.08] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
      </div>

      {err && <p className="mb-3 text-sm text-red-400">{err}</p>}

      {!data ? (
        <p className="py-4 text-sm text-text-secondary">Cargando datos de versiones…</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Tile
              active={openTab === 'apkLatest'}
              onClick={() => toggleTab('apkLatest')}
              icon={<Smartphone className="h-4 w-4 text-emerald-400" />}
              accent="text-emerald-400"
              ring="border-emerald-400/40 bg-emerald-500/[0.07]"
              title={`APK última (v${data.latestVersionName})`}
              stats={data.counts.apkLatest}
            />
            <Tile
              active={openTab === 'apkOld'}
              onClick={() => toggleTab('apkOld')}
              icon={<Smartphone className="h-4 w-4 text-amber-400" />}
              accent="text-amber-400"
              ring="border-amber-400/40 bg-amber-500/[0.07]"
              title="APK anterior"
              stats={data.counts.apkOld}
            />
            <Tile
              active={openTab === 'web'}
              onClick={() => toggleTab('web')}
              icon={<Globe className="h-4 w-4 text-sky-400" />}
              accent="text-sky-400"
              ring="border-sky-400/40 bg-sky-500/[0.07]"
              title="Web (navegador)"
              stats={data.counts.web}
            />
          </div>

          {/* Barra proporcional de distribución */}
          <div className="mt-4">
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/10">
              {pctLatest > 0 && <div style={{ width: `${pctLatest}%` }} className="bg-emerald-400 transition-all" />}
              {pctOld > 0 && <div style={{ width: `${pctOld}%` }} className="bg-amber-400 transition-all" />}
              {pctWeb > 0 && <div style={{ width: `${pctWeb}%` }} className="bg-sky-400/80 transition-all" />}
            </div>
            <p className="mt-2 text-xs text-text-secondary">
              Toca cualquier tarjeta para ver la lista de personas. Los usuarios en v{data.latestVersionName} se detectan al abrir la app.
            </p>
          </div>

          {openTab && (
            <div className="mt-4 rounded-xl border border-white/10 bg-black/30 p-3.5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-white">
                  {openTab === 'apkLatest'
                    ? `En APK v${data.latestVersionName}`
                    : openTab === 'apkOld'
                      ? 'En APK anterior (pendientes de actualizar)'
                      : 'En Web (navegador)'}{' '}
                  <span className="font-normal text-text-secondary">({activeRows.length})</span>
                </p>
                <div className="flex gap-1 rounded-lg bg-white/[0.06] p-0.5 text-xs">
                  {(['ALL', 'DRIVER', 'PASSENGER'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRoleFilter(r)}
                      className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                        roleFilter === r ? 'bg-gold-primary text-black' : 'text-white/75 hover:text-white'
                      }`}
                    >
                      {r === 'ALL' ? 'Todos' : r === 'DRIVER' ? 'Conductores' : 'Pasajeros'}
                    </button>
                  ))}
                </div>
              </div>

              {activeRows.length === 0 ? (
                <p className="py-3 text-sm text-text-secondary">Ningún usuario en este grupo.</p>
              ) : (
                <ul className="max-h-72 divide-y divide-white/10 overflow-y-auto pr-1">
                  {activeRows.map((u) => (
                    <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                      <span className="min-w-0">
                        <span className="inline-flex items-center gap-2 font-semibold text-white">
                          {u.onlineNow && <span className="h-2 w-2 rounded-full bg-emerald-400" title="En línea ahora" />}
                          {u.name}
                        </span>
                        <span className="block text-xs text-text-secondary">
                          {roleLabel(u.role)}{u.phone ? ` · ${u.phone}` : ''} · {u.appVersion}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs tabular-nums text-text-secondary">
                        {u.onlineNow ? 'En línea' : (u.lastSeenAt ? fmtAgo(u.lastSeenAt) : 'sin actividad reciente')}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Tile({
  active,
  onClick,
  icon,
  accent,
  ring,
  title,
  stats,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  accent: string;
  ring: string;
  title: string;
  stats: BucketStats;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={active}
      className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition-colors ${
        active ? ring : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/80">
          {icon}
          {title}
        </span>
        {active ? <ChevronUp className="h-4 w-4 text-white/60" /> : <ChevronDown className="h-4 w-4 text-white/60" />}
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <span className={`font-display text-3xl font-extrabold leading-none tabular-nums ${accent}`}>
          {stats.total}
        </span>
        {stats.onlineNow > 0 && (
          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
            {stats.onlineNow} en línea
          </span>
        )}
      </div>
      <p className="mt-2 text-xs text-text-secondary">
        {stats.drivers} cond. · {stats.passengers} pasaj.
      </p>
    </button>
  );
}
