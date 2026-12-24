'use client';

import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Car, MapPin, MessageCircle, Navigation } from 'lucide-react';

interface BasicOverviewData {
  onlineDrivers: number;
  driversByRegion: Record<string, number>;
  activeRides: number;
  searchingRides: number;
  todayCompletedTrips: number;
  whatsappWaitingHuman: number;
}

interface RecentChat {
  phone: string;
  name: string;
  lastUserAtMs: number;
  history?: { role: 'user' | 'model'; text: string }[];
}

function fmtAgo(ms: number): string {
  if (!ms) return '';
  const mins = Math.floor(Math.max(0, Date.now() - ms) / 60_000);
  if (mins < 1) return 'ahora';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

/**
 * Pantalla 2: Resumen operativo fiel al diseño glassmorphism (sin datos de dinero ni recargas).
 */
export function ManagerOverview({
  userName,
  onOpenChat,
  onUnauthorized,
}: {
  userName: string;
  onOpenChat: (phone: string) => void;
  onUnauthorized: () => void;
}) {
  const [region, setRegion] = useState<'RIBERALTA' | 'SANTA_CRUZ'>('RIBERALTA');
  const [data, setData] = useState<BasicOverviewData | null>(null);
  const [recentChats, setRecentChats] = useState<RecentChat[]>([]);

  const load = useCallback(async () => {
    try {
      const [ovRes, waRes] = await Promise.all([
        fetch('/api/admin/overview-basic', { cache: 'no-store' }),
        fetch('/api/admin/whatsapp', { cache: 'no-store' }),
      ]);
      if (ovRes.status === 401 || waRes.status === 401) {
        onUnauthorized();
        return;
      }
      const ov = await ovRes.json().catch(() => null);
      if (ov?.ok) setData(ov);
      const wa = await waRes.json().catch(() => null);
      if (wa?.ok && Array.isArray(wa.chats)) setRecentChats(wa.chats.slice(0, 4));
    } catch {}
  }, [onUnauthorized]);

  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const id = window.setInterval(() => void load(), 15_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [load]);

  const rbtCount = data?.driversByRegion?.RIBERALTA ?? 0;
  const sczCount = data?.driversByRegion?.SANTA_CRUZ ?? 0;
  const displayedDrivers = region === 'RIBERALTA' ? rbtCount : sczCount;

  return (
    <div className="mx-auto w-full max-w-md pb-24">
      {/* Saludo superior */}
      <header className="mb-5 flex items-center gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#FFC61A]">
          <img src="/logo.png" alt="LlamaGO" className="h-8 w-8 object-contain" />
        </div>
        <div>
          <h1 className="font-display text-xl font-extrabold leading-tight text-white">
            Hola, {userName.split(' ')[0]}
          </h1>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-white/60">
            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34D399]" />
            En vivo
          </p>
        </div>
      </header>

      {/* Selector de ciudad Riberalta | Santa Cruz */}
      <div className="mb-5 grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-[#0B1116]/70 p-1 backdrop-blur-xl">
        <button
          type="button"
          onClick={() => setRegion('RIBERALTA')}
          className={`flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition ${
            region === 'RIBERALTA'
              ? 'border border-[#FFC61A]/40 bg-[#FFC61A]/15 text-[#FFD84D]'
              : 'text-white/55 hover:text-white'
          }`}
        >
          <MapPin className="h-3.5 w-3.5" aria-hidden /> Riberalta
        </button>
        <button
          type="button"
          onClick={() => setRegion('SANTA_CRUZ')}
          className={`flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition ${
            region === 'SANTA_CRUZ'
              ? 'border border-[#FFC61A]/40 bg-[#FFC61A]/15 text-[#FFD84D]'
              : 'text-white/55 hover:text-white'
          }`}
        >
          <Navigation className="h-3.5 w-3.5" aria-hidden /> Santa Cruz
        </button>
      </div>

      {/* Cuadrícula 2×2 de KPIs */}
      <section className="grid grid-cols-2 gap-3">
        <div className="rounded-[22px] border border-white/10 bg-[#0B1116]/75 p-4 backdrop-blur-xl">
          <div className="flex items-start justify-between">
            <span className="font-display text-3xl font-extrabold tabular-nums text-[#FFC61A] drop-shadow-[0_0_12px_rgba(255,198,26,0.3)]">
              {data ? displayedDrivers : '–'}
            </span>
            <Car className="h-4 w-4 text-[#FFC61A]/80" aria-hidden />
          </div>
          <p className="mt-2 text-xs font-semibold text-white/85">Conductores en línea</p>
          <p className="mt-0.5 text-[11px] text-white/45">
            Riberalta {rbtCount} · SCZ {sczCount}
          </p>
        </div>

        <div className="rounded-[22px] border border-white/10 bg-[#0B1116]/75 p-4 backdrop-blur-xl">
          <div className="flex items-start justify-between">
            <span className="font-display text-3xl font-extrabold tabular-nums text-white">
              {data ? data.activeRides : '–'}
            </span>
            <Navigation className="h-4 w-4 text-white/55" aria-hidden />
          </div>
          <p className="mt-2 text-xs font-semibold text-white/85">Viajes en curso</p>
          <p className="mt-0.5 text-[11px] text-white/45">
            {data ? `${data.searchingRides} buscando` : 'Actualizando…'}
          </p>
        </div>

        <div className="rounded-[22px] border border-white/10 bg-[#0B1116]/75 p-4 backdrop-blur-xl">
          <div className="flex items-start justify-between">
            <span className="font-display text-3xl font-extrabold tabular-nums text-white">
              {data ? data.todayCompletedTrips : '–'}
            </span>
            <CalendarDays className="h-4 w-4 text-white/55" aria-hidden />
          </div>
          <p className="mt-2 text-xs font-semibold text-white/85">Viajes hoy</p>
          <p className="mt-0.5 text-[11px] text-white/45">Completados</p>
        </div>

        <div className="rounded-[22px] border border-emerald-400/25 bg-[#0B1116]/75 p-4 backdrop-blur-xl">
          <div className="flex items-start justify-between">
            <span className="font-display text-3xl font-extrabold tabular-nums text-emerald-400">
              {data ? data.whatsappWaitingHuman : '–'}
            </span>
            <span className="relative flex h-3 w-3">
              {(data?.whatsappWaitingHuman ?? 0) > 0 && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              )}
              <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-400" />
            </span>
          </div>
          <p className="mt-2 text-xs font-semibold text-white/85">Chats esperando</p>
          <p className="mt-0.5 text-[11px] text-emerald-300/75">Asesor humano</p>
        </div>
      </section>

      {/* Actividad reciente */}
      <section className="mt-6">
        <h2 className="mb-3 text-sm font-bold text-white/90">Actividad reciente</h2>
        <div className="space-y-2.5">
          {recentChats.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#0B1116]/60 p-4 text-center text-xs text-white/50">
              Sin conversaciones recientes todavía.
            </div>
          ) : (
            recentChats.map((c) => {
              const lastMsg = c.history?.[c.history.length - 1]?.text || 'Nuevo mensaje';
              return (
                <button
                  key={c.phone}
                  type="button"
                  onClick={() => onOpenChat(c.phone)}
                  className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-[#0B1116]/70 px-3.5 py-3 text-left backdrop-blur-xl transition hover:border-white/20"
                >
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/[0.08] text-xs font-bold text-[#FFD84D]">
                    {c.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold text-white">{c.name}</span>
                      <span className="shrink-0 text-[11px] tabular-nums text-white/45">
                        {fmtAgo(c.lastUserAtMs)}
                      </span>
                    </div>
                    <p className="truncate text-xs text-white/55">{lastMsg}</p>
                  </div>
                  <MessageCircle className="h-4 w-4 shrink-0 text-emerald-400/80" aria-hidden />
                </button>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
