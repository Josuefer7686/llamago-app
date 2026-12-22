'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Chip } from './ui';

type ScopeKey = 'play' | 'v19' | 'all';
type RangeKey = 'test' | 'all';

interface DayBucket {
  total: number;
  passengers: number;
  drivers: number;
  meets12: boolean;
}

interface DayRow {
  date: string;
  label: string;
  inTestWindow: boolean;
  isToday: boolean;
  isCompleted: boolean;
  hoursLogged: number;
  all: DayBucket;
  play: DayBucket;
  v19: DayBucket;
  orders: { rides: number; deliveries: number; errands: number; total: number };
}

interface ScoreBreakdownItem {
  id: string;
  label: string;
  detail: string;
  points: number;
  max: number;
  ok: boolean;
}

interface ScopeScore {
  percent: number;
  label: string;
  tone: 'good' | 'warn' | 'bad';
  daysMeeting12: number;
  completedDays: number;
  streakDays: number;
  avgLast3: number;
  avgLast7: number;
  breakdown: ScoreBreakdownItem[];
}

interface ReadinessResponse {
  ok: boolean;
  cached?: boolean;
  generatedAt: number;
  today: string;
  testStart: string;
  testStartLabel: string;
  targetEndDate: string;
  targetEndLabel: string;
  earliestRecordedDay: string;
  earliestRecordedLabel: string;
  targetDays: number;
  targetDailyUsers: number;
  completedDaysInWindow: number;
  daysLeft: number;
  onlineNow: { total: number; passengers: number; drivers: number; playStore: number };
  totals: {
    all: { total: number; passengers: number; drivers: number };
    play: { total: number; passengers: number; drivers: number };
    v19: { total: number; passengers: number; drivers: number };
    playPool: { total: number; passengers: number; drivers: number };
    v19Pool: { total: number; passengers: number; drivers: number };
    testersRegisteredOnWeb: number;
    orders: { rides: number; deliveries: number; errands: number; total: number };
  };
  scores: Record<ScopeKey, ScopeScore>;
  daily: DayRow[];
  tips: string[];
  note: string;
  error?: string;
}

const SCOPE_LABELS: Record<ScopeKey, string> = {
  play: 'Play Store (1.0.15+)',
  v19: 'Solo v1.0.19',
  all: 'Todos (App + Web)',
};

function fmtTime(ms: number) {
  try {
    return new Date(ms).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function ReadinessGauge({ percent, tone }: { percent: number; tone: 'good' | 'warn' | 'bad' }) {
  const size = 168;
  const stroke = 13;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - Math.max(0, Math.min(100, percent)) / 100);
  const strokeColor =
    tone === 'good' ? '#34d399' : tone === 'warn' ? '#f5c518' : '#fb7185';
  const glowColor =
    tone === 'good'
      ? 'drop-shadow(0 0 18px rgba(52,211,153,0.32))'
      : tone === 'warn'
        ? 'drop-shadow(0 0 18px rgba(245,197,24,0.32))'
        : 'drop-shadow(0 0 18px rgba(251,113,133,0.3))';

  return (
    <div className="relative flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        style={{ filter: glowColor }}
        role="img"
        aria-label={`Probabilidad estimada: ${percent}%`}
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.09)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 700ms cubic-bezier(0.22,1,0.36,1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-display text-4xl font-black tabular-nums leading-none text-white">
          {percent}%
        </span>
        <span className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
          estimado
        </span>
      </div>
    </div>
  );
}

export function PlayReadinessView({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [data, setData] = useState<ReadinessResponse | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [scope, setScope] = useState<ScopeKey>('play');
  const [range, setRange] = useState<RangeKey>('test');
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(
    async (force = false) => {
      if (force) setRefreshing(true);
      else setLoading(true);
      setError('');
      try {
        const res = await fetch(`/api/admin/play-readiness${force ? '?refresh=1' : ''}`, {
          cache: 'no-store',
        });
        if (res.status === 401) {
          onUnauthorized();
          return;
        }
        const json = (await res.json()) as ReadinessResponse;
        if (!json.ok) throw new Error(json.error || 'Error al cargar el informe');
        setData(json);
        setSelectedDay((prev) => prev || json.today);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'No se pudo cargar el informe.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onUnauthorized],
  );

  useEffect(() => {
    let active = true;
    fetch('/api/admin/play-readiness', { cache: 'no-store' })
      .then(async (res) => {
        if (res.status === 401) {
          if (active) onUnauthorized();
          return;
        }
        const json = (await res.json()) as ReadinessResponse;
        if (!json.ok) throw new Error(json.error || 'Error al cargar el informe');
        if (active) {
          setData(json);
          setSelectedDay((prev) => prev || json.today);
        }
      })
      .catch((e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : 'No se pudo cargar el informe.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [onUnauthorized]);

  const rows = useMemo(() => {
    if (!data) return [];
    return range === 'test' ? data.daily.filter((d) => d.inTestWindow) : data.daily;
  }, [data, range]);

  const score = data?.scores[scope] ?? null;
  const scopeTotals = data?.totals[scope] ?? { total: 0, passengers: 0, drivers: 0 };

  const activeRow = useMemo(() => {
    if (!rows.length) return null;
    return rows.find((d) => d.date === selectedDay) || rows[rows.length - 1];
  }, [rows, selectedDay]);

  const chartMax = useMemo(() => {
    if (!data) return 20;
    const peak = Math.max(
      data.targetDailyUsers + 4,
      ...rows.map((d) => d[scope].passengers + d[scope].drivers),
    );
    return Math.ceil(peak / 5) * 5;
  }, [data, rows, scope]);

  const copyReport = async () => {
    if (!data || !score) return;
    const lines = [
      `Informe Prueba Cerrada Play Store — LlamaGO (${data.today})`,
      `Filtro: ${SCOPE_LABELS[scope]}`,
      `Probabilidad estimada: ${score.percent}% (${score.label})`,
      `Progreso: ${data.completedDaysInWindow}/${data.targetDays} días cerrados · Faltan ${data.daysLeft} días (meta: ${data.targetEndLabel})`,
      `Días con ≥ ${data.targetDailyUsers} personas activas: ${score.daysMeeting12}/${score.completedDays}`,
      `Promedio últimos 3 días cerrados: ${score.avgLast3}/día | últimos 7 días: ${score.avgLast7}/día`,
      `Usuarios únicos en la ventana (${data.testStartLabel}–${data.today}): ${scopeTotals.total} (${scopeTotals.passengers} pasajeros, ${scopeTotals.drivers} conductores)`,
      `Pedidos reales en la prueba: ${data.totals.orders.total} (${data.totals.orders.rides} viajes, ${data.totals.orders.deliveries} deliveries, ${data.totals.orders.errands} mandados)`,
      '',
      'Detalle diario:',
      ...data.daily
        .filter((d) => d.inTestWindow)
        .map((d) => {
          const b = d[scope];
          const status = d.isToday ? 'en curso' : b.meets12 ? 'cumple ≥12' : 'bajo 12';
          return `- ${d.label}: ${b.total} total (${b.passengers}P / ${b.drivers}D) · ${status} · ${d.orders.total} pedidos`;
        }),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      /* ignore */
    }
  };

  if (loading && !data) {
    return (
      <div className="max-w-5xl space-y-4">
        <div className="h-8 w-64 animate-pulse rounded-lg bg-white/10" />
        <div className="h-52 animate-pulse rounded-2xl border border-white/10 bg-surface" />
        <div className="h-72 animate-pulse rounded-2xl border border-white/10 bg-surface" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="max-w-2xl rounded-2xl border border-rose-400/30 bg-surface p-6">
        <p className="font-bold text-rose-300">No se pudo cargar el informe</p>
        <p className="mt-1 text-sm text-text-secondary">{error}</p>
        <button
          onClick={() => void load(true)}
          className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-gold-primary px-4 text-sm font-black text-background"
        >
          <RefreshCw className="h-4 w-4" aria-hidden /> Reintentar
        </button>
      </div>
    );
  }

  if (!data || !score) return null;

  const goalPct = (data.targetDailyUsers / chartMax) * 100;
  const barWidthClass = range === 'test' ? 'min-w-[26px]' : 'min-w-[18px]';

  return (
    <div className="min-w-0 max-w-5xl space-y-6">
      {/* Encabezado */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-gold-primary" aria-hidden />
            <h1 className="font-display text-2xl font-extrabold">Prueba Play Store (14 días)</h1>
          </div>
          <p className="mt-1 text-[15px] text-text-secondary">
            Seguimiento diario de pasajeros y conductores que abrieron la app desde el{' '}
            <strong className="text-white">{data.testStartLabel}</strong> hasta hoy ({data.today}).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={copyReport}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/15 px-3.5 text-sm font-semibold text-white/90 hover:bg-white/[0.06]"
          >
            {copied ? (
              <>
                <ClipboardCheck className="h-4 w-4 text-emerald-300" aria-hidden /> Copiado
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" aria-hidden /> Copiar informe
              </>
            )}
          </button>
          <button
            onClick={() => void load(true)}
            disabled={refreshing}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-gold-primary px-4 text-sm font-black text-background disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden />
            {refreshing ? 'Actualizando…' : 'Actualizar'}
          </button>
        </div>
      </header>

      {/* Filtros */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Filtro de usuarios" className="flex flex-wrap gap-2">
          {(['play', 'v19', 'all'] as ScopeKey[]).map((k) => (
            <button
              key={k}
              role="tab"
              aria-selected={scope === k}
              onClick={() => setScope(k)}
              className={`h-9 rounded-full px-3.5 text-sm font-semibold transition-colors ${
                scope === k
                  ? 'bg-gold-primary text-background'
                  : 'border border-white/15 text-white/80 hover:bg-white/[0.06]'
              }`}
            >
              {SCOPE_LABELS[k]}
            </button>
          ))}
        </div>
        <div role="tablist" aria-label="Rango de fechas" className="flex gap-2">
          <button
            role="tab"
            aria-selected={range === 'test'}
            onClick={() => setRange('test')}
            className={`h-9 rounded-full px-3 text-xs font-semibold transition-colors ${
              range === 'test'
                ? 'bg-white/15 text-white'
                : 'border border-white/10 text-text-secondary hover:text-white'
            }`}
          >
            Desde {data.testStartLabel}
          </button>
          <button
            role="tab"
            aria-selected={range === 'all'}
            onClick={() => setRange('all')}
            className={`h-9 rounded-full px-3 text-xs font-semibold transition-colors ${
              range === 'all'
                ? 'bg-white/15 text-white'
                : 'border border-white/10 text-text-secondary hover:text-white'
            }`}
          >
            Todo ({data.earliestRecordedLabel}+)
          </button>
        </div>
      </div>

      {/* Tarjeta principal: Gauge de probabilidad + resumen rápido */}
      <section className="rounded-2xl border border-gold-primary/30 bg-surface p-5 md:p-6">
        <div className="flex flex-col items-center gap-6 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
            <ReadinessGauge percent={score.percent} tone={score.tone} />
            <div className="text-center sm:text-left">
              <Chip tone={score.tone}>{score.label}</Chip>
              <h2 className="mt-2 font-display text-xl font-extrabold text-white">
                {data.completedDaysInWindow}/{data.targetDays} días cerrados
                {data.daysLeft > 0 ? (
                  <span className="ml-2 text-base font-bold text-gold-light">
                    (faltan {data.daysLeft})
                  </span>
                ) : (
                  <span className="ml-2 text-base font-bold text-emerald-300">¡Completado!</span>
                )}
              </h2>
              <p className="mt-1 max-w-md text-sm leading-relaxed text-text-secondary">
                Estimación orientativa basada en los días cumplidos, actividad diaria de{' '}
                <strong className="text-white">{SCOPE_LABELS[scope]}</strong>, base de verificadores y
                pedidos reales.{' '}
                <span className="text-white/70">Meta en Play Console: {data.targetEndLabel}.</span>
              </p>
              <p className="mt-1.5 text-xs text-text-secondary">
                Actualizado a las {fmtTime(data.generatedAt)}
                {data.cached ? ' · caché 1 min' : ''}
              </p>
            </div>
          </div>

          {/* En línea ahora */}
          <div className="grid w-full grid-cols-2 gap-2.5 sm:w-auto sm:min-w-[230px]">
            <div className="rounded-xl border border-white/10 bg-background/60 px-3.5 py-2.5">
              <p className="text-xs text-text-secondary">En línea ahora</p>
              <p className="font-display text-2xl font-extrabold tabular-nums text-gold-primary">
                {data.onlineNow.total}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-background/60 px-3.5 py-2.5">
              <p className="text-xs text-text-secondary">En Play Store</p>
              <p className="font-display text-2xl font-extrabold tabular-nums text-emerald-300">
                {data.onlineNow.playStore}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-background/60 px-3.5 py-2.5">
              <p className="text-xs text-text-secondary">Pasajeros ahora</p>
              <p className="font-display text-xl font-extrabold tabular-nums text-white">
                {data.onlineNow.passengers}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-background/60 px-3.5 py-2.5">
              <p className="text-xs text-text-secondary">Conductores ahora</p>
              <p className="font-display text-xl font-extrabold tabular-nums text-white">
                {data.onlineNow.drivers}
              </p>
            </div>
          </div>
        </div>

        {/* KPIs rápidos del período */}
        <div className="mt-6 grid grid-cols-2 gap-3 border-t border-white/10 pt-5 md:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-background/40 px-4 py-3">
            <p className="text-xs text-text-secondary">Únicos desde {data.testStartLabel}</p>
            <p className="mt-0.5 font-display text-2xl font-extrabold tabular-nums text-white">
              {scopeTotals.total}
            </p>
            <p className="text-xs text-text-secondary">
              {scopeTotals.passengers} P · {scopeTotals.drivers} D
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-background/40 px-4 py-3">
            <p className="text-xs text-text-secondary">Días ≥ {data.targetDailyUsers} activos</p>
            <p className="mt-0.5 font-display text-2xl font-extrabold tabular-nums text-emerald-300">
              {score.daysMeeting12}/{score.completedDays}
            </p>
            <p className="text-xs text-text-secondary">Racha actual: {score.streakDays} d</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-background/40 px-4 py-3">
            <p className="text-xs text-text-secondary">Promedio diario</p>
            <p className="mt-0.5 font-display text-2xl font-extrabold tabular-nums text-gold-primary">
              {score.avgLast3}
            </p>
            <p className="text-xs text-text-secondary">Últ. 3 d · 7 d: {score.avgLast7}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-background/40 px-4 py-3">
            <p className="text-xs text-text-secondary">Pedidos en la prueba</p>
            <p className="mt-0.5 font-display text-2xl font-extrabold tabular-nums text-white">
              {data.totals.orders.total}
            </p>
            <p className="text-xs text-text-secondary">
              {data.totals.orders.rides} viajes · {data.totals.orders.deliveries} deliv ·{' '}
              {data.totals.orders.errands} mand
            </p>
          </div>
        </div>
      </section>

      {/* Gráfica diaria apilada */}
      <section className="rounded-2xl border border-white/10 bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-extrabold">
              Personas que abrieron la app por día
            </h2>
            <p className="text-xs text-text-secondary">
              Toca una barra para ver el detalle. La línea punteada marca el mínimo de{' '}
              {data.targetDailyUsers} personas/día.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 text-white/90">
              <span className="h-2.5 w-2.5 rounded-sm bg-gold-primary" aria-hidden /> Pasajeros
            </span>
            <span className="inline-flex items-center gap-1.5 text-white/90">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" aria-hidden /> Conductores
            </span>
            <span className="inline-flex items-center gap-1.5 text-rose-300">
              <span className="h-0.5 w-3 border-t-2 border-dashed border-rose-300/80" aria-hidden />{' '}
              Meta {data.targetDailyUsers}
            </span>
          </div>
        </div>

        <div className="mt-5 overflow-x-auto pb-2">
          <div className="relative flex h-56 min-w-[420px] items-end gap-1.5 border-b border-white/15 px-1 pt-4">
            {/* Línea de meta 12 */}
            <div
              className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-dashed border-rose-300/60"
              style={{ bottom: `${Math.min(96, goalPct)}%` }}
            >
              <span className="absolute -top-5 right-0 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-200">
                Meta {data.targetDailyUsers}
              </span>
            </div>

            {rows.map((row) => {
              const b = row[scope];
              const sumPD = b.passengers + b.drivers;
              const pPct = (b.passengers / chartMax) * 100;
              const dPct = (b.drivers / chartMax) * 100;
              const isSelected = activeRow?.date === row.date;
              const outsideTest = !row.inTestWindow;

              return (
                <button
                  key={row.date}
                  type="button"
                  onClick={() => setSelectedDay(row.date)}
                  title={`${row.label}: ${b.total} únicos (${b.passengers} pasajeros, ${b.drivers} conductores)`}
                  className={`group flex h-full flex-1 flex-col items-center justify-end focus:outline-none ${barWidthClass} ${
                    outsideTest ? 'opacity-55' : ''
                  }`}
                >
                  <span
                    className={`mb-1 text-[10px] font-bold tabular-nums transition-colors ${
                      isSelected
                        ? 'text-gold-light'
                        : b.meets12
                          ? 'text-emerald-300'
                          : row.isToday
                            ? 'text-sky-300'
                            : 'text-rose-300'
                    }`}
                  >
                    {b.total}
                  </span>
                  <div
                    className={`flex w-full max-w-[34px] flex-col justify-end overflow-hidden rounded-t-md transition-all ${
                      isSelected ? 'ring-2 ring-white/80' : 'group-hover:brightness-110'
                    } ${row.isToday ? 'border border-dashed border-sky-300/70' : ''}`}
                    style={{ height: `${Math.max(sumPD > 0 ? 4 : 0, Math.min(100, pPct + dPct))}%` }}
                  >
                    {b.drivers > 0 && (
                      <div
                        className="w-full bg-emerald-400"
                        style={{ height: `${(b.drivers / Math.max(1, sumPD)) * 100}%` }}
                      />
                    )}
                    {b.passengers > 0 && (
                      <div
                        className="w-full bg-gold-primary"
                        style={{ height: `${(b.passengers / Math.max(1, sumPD)) * 100}%` }}
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
          {/* Etiquetas de fecha */}
          <div className="mt-1.5 flex min-w-[420px] gap-1.5 px-1">
            {rows.map((row) => (
              <div
                key={row.date}
                className={`flex-1 text-center text-[10px] tabular-nums ${barWidthClass} ${
                  activeRow?.date === row.date
                    ? 'font-bold text-gold-light'
                    : row.isToday
                      ? 'font-semibold text-sky-300'
                      : 'text-text-secondary'
                }`}
              >
                {row.label.replace(' dic', '')}
                {row.isToday ? '*' : ''}
              </div>
            ))}
          </div>
        </div>

        {/* Detalle del día seleccionado */}
        {activeRow && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-background/50 px-4 py-3 text-sm">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-display font-extrabold text-white">
                {activeRow.label} ({activeRow.date})
              </span>
              {activeRow.isToday ? (
                <Chip tone="info">Hoy (en curso)</Chip>
              ) : !activeRow.inTestWindow ? (
                <Chip tone="neutral">Antes de la prueba</Chip>
              ) : activeRow[scope].meets12 ? (
                <Chip tone="good">Cumple ≥ {data.targetDailyUsers}</Chip>
              ) : (
                <Chip tone="bad">Bajo {data.targetDailyUsers}</Chip>
              )}
            </div>
            <div className="flex flex-wrap gap-4 tabular-nums text-xs sm:text-sm">
              <span>
                Total: <strong className="text-white">{activeRow[scope].total}</strong>
              </span>
              <span>
                Pasajeros:{' '}
                <strong className="text-gold-primary">{activeRow[scope].passengers}</strong>
              </span>
              <span>
                Conductores:{' '}
                <strong className="text-emerald-300">{activeRow[scope].drivers}</strong>
              </span>
              <span>
                Pedidos: <strong className="text-white">{activeRow.orders.total}</strong>
              </span>
              <span className="text-text-secondary">{activeRow.hoursLogged} h con señal</span>
            </div>
          </div>
        )}
      </section>

      {/* Desglose del puntaje + Consejos */}
      <div className="grid gap-6 lg:grid-cols-5">
        <section className="rounded-2xl border border-white/10 bg-surface p-5 lg:col-span-3">
          <h2 className="font-display text-lg font-extrabold">¿Cómo se calcula el {score.percent}%?</h2>
          <p className="mt-1 text-xs text-text-secondary">
            Cada punto refleja qué tan sólidos son los datos antes de pedir acceso a producción.
          </p>
          <ul className="mt-4 space-y-4">
            {score.breakdown.map((item) => {
              const pct = item.max > 0 ? Math.min(100, (item.points / item.max) * 100) : 0;
              return (
                <li key={item.id}>
                  <div className="flex items-start justify-between gap-3 text-sm">
                    <div className="flex items-start gap-2">
                      {item.ok ? (
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                          aria-hidden
                        />
                      ) : (
                        <AlertTriangle
                          className="mt-0.5 h-4 w-4 shrink-0 text-gold-primary"
                          aria-hidden
                        />
                      )}
                      <div>
                        <p className="font-semibold text-white">{item.label}</p>
                        <p className="text-xs text-text-secondary">{item.detail}</p>
                      </div>
                    </div>
                    <span className="shrink-0 font-display text-sm font-extrabold tabular-nums text-white">
                      {item.points}/{item.max}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        item.ok ? 'bg-emerald-400' : 'bg-gold-primary'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="space-y-4 lg:col-span-2">
          <div className="rounded-2xl border border-white/10 bg-surface p-5">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-gold-primary" aria-hidden />
              <h2 className="font-display text-lg font-extrabold">Qué hacer ahora</h2>
            </div>
            <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-white/90">
              {data.tips.map((t, i) => (
                <li key={i} className="flex gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gold-primary" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-white/10 bg-surface p-5 text-xs leading-relaxed text-text-secondary">
            <p className="font-semibold text-white">Sobre estos números</p>
            <p className="mt-1.5">
              La base actual detectada en <code className="text-white/80">presence</code> es de{' '}
              <strong className="text-white">{data.totals.playPool.total}</strong> usuarios en Play
              Store (<strong className="text-white">{data.totals.playPool.passengers}</strong> P /{' '}
              <strong className="text-white">{data.totals.playPool.drivers}</strong> D) y{' '}
              <strong className="text-white">{data.totals.v19Pool.total}</strong> en v1.0.19.
            </p>
            <p className="mt-2">{data.note}</p>
          </div>
        </section>
      </div>

      {/* Tabla detallada por día */}
      <section className="rounded-2xl border border-white/10 bg-surface p-5">
        <h2 className="font-display text-lg font-extrabold">
          Informe diario completo ({rows.length} días)
        </h2>
        <p className="mt-1 text-xs text-text-secondary">
          Personas distintas que abrieron la app al menos 1 vez en el día (hora de Bolivia, UTC-4).
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs font-semibold text-text-secondary">
                <th className="py-2.5 pr-3">Día</th>
                <th className="px-3 py-2.5 text-right">Pasajeros</th>
                <th className="px-3 py-2.5 text-right">Conductores</th>
                <th className="px-3 py-2.5 text-right">Total</th>
                <th className="px-3 py-2.5 text-right">Pedidos</th>
                <th className="px-3 py-2.5 text-right">Horas c/ señal</th>
                <th className="py-2.5 pl-3 text-right">Requisito</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {[...rows].reverse().map((row) => {
                const b = row[scope];
                const isSel = activeRow?.date === row.date;
                return (
                  <tr
                    key={row.date}
                    onClick={() => setSelectedDay(row.date)}
                    className={`cursor-pointer transition-colors hover:bg-white/[0.04] ${
                      isSel ? 'bg-gold-primary/[0.07]' : ''
                    }`}
                  >
                    <td className="py-2.5 pr-3 font-semibold text-white">
                      {row.label}
                      <span className="ml-2 text-xs font-normal text-text-secondary">
                        {row.date}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-gold-light">
                      {b.passengers}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-emerald-300">
                      {b.drivers}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold tabular-nums text-white">
                      {b.total}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-text-secondary">
                      {row.orders.total > 0 ? (
                        <span className="text-white/90">{row.orders.total}</span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-text-secondary">
                      {row.hoursLogged} h
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      {row.isToday ? (
                        <Chip tone="info">En curso</Chip>
                      ) : !row.inTestWindow ? (
                        <Chip tone="neutral">Previo</Chip>
                      ) : b.meets12 ? (
                        <Chip tone="good">Cumple ≥12</Chip>
                      ) : (
                        <Chip tone="bad">Faltaron {Math.max(0, data.targetDailyUsers - b.total)}</Chip>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
