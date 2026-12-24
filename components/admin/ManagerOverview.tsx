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
 * Pantalla 2 (60 fps matte OLED, sin blur ni sombras pesadas): Resumen operativo.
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
      <header className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="font-display text-xl font-extrabold text-[#F9FAFB]">
            Hola, {userName.split(' ')[0]}
          </h1>
          <p className="text-xs text-[#9CA3AF]">Resumen en vivo</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#1F2937] bg-[#0E141B] px-2.5 py-1 text-[11px] font-bold text-[#22C55E]">
          <span className="h-2 w-2 rounded-full bg-[#22C55E]" />
          En vivo
        </span>
      </header>

      {/* Selector Riberalta | Santa Cruz */}
      <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-xl border border-[#1F2937] bg-[#0E141B] p-1">
        <button
          type="button"
          onClick={() => setRegion('RIBERALTA')}
          className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-bold ${
            region === 'RIBERALTA' ? 'bg-[#161E27] text-[#FFC61A]' : 'text-[#9CA3AF]'
          }`}
        >
          <MapPin className="h-3.5 w-3.5" aria-hidden /> Riberalta
        </button>
        <button
          type="button"
          onClick={() => setRegion('SANTA_CRUZ')}
          className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-bold ${
            region === 'SANTA_CRUZ' ? 'bg-[#161E27] text-[#FFC61A]' : 'text-[#9CA3AF]'
          }`}
        >
          <Navigation className="h-3.5 w-3.5" aria-hidden /> Santa Cruz
        </button>
      </div>

      {/* KPIs 2×2 planos */}
      <section className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-[#1F2937] bg-[#0E141B] p-4">
          <div className="flex items-start justify-between">
            <span className="font-display text-3xl font-extrabold tabular-nums text-[#FFC61A]">
              {data ? displayedDrivers : '–'}
            </span>
            <Car className="h-4 w-4 text-[#FFC61A]" aria-hidden />
          </div>
          <p className="mt-1.5 text-xs font-semibold text-[#F9FAFB]">Conductores en línea</p>
          <p className="mt-0.5 text-[11px] text-[#9CA3AF]">
            RBT {rbtCount} · SCZ {sczCount}
          </p>
        </div>

        <div className="rounded-2xl border border-[#1F2937] bg-[#0E141B] p-4">
          <div className="flex items-start justify-between">
            <span className="font-display text-3xl font-extrabold tabular-nums text-[#F9FAFB]">
              {data ? data.activeRides : '–'}
            </span>
            <Navigation className="h-4 w-4 text-[#9CA3AF]" aria-hidden />
          </div>
          <p className="mt-1.5 text-xs font-semibold text-[#F9FAFB]">Viajes en curso</p>
          <p className="mt-0.5 text-[11px] text-[#9CA3AF]">
            {data ? `${data.searchingRides} buscando` : 'Cargando…'}
          </p>
        </div>

        <div className="rounded-2xl border border-[#1F2937] bg-[#0E141B] p-4">
          <div className="flex items-start justify-between">
            <span className="font-display text-3xl font-extrabold tabular-nums text-[#F9FAFB]">
              {data ? data.todayCompletedTrips : '–'}
            </span>
            <CalendarDays className="h-4 w-4 text-[#9CA3AF]" aria-hidden />
          </div>
          <p className="mt-1.5 text-xs font-semibold text-[#F9FAFB]">Viajes hoy</p>
          <p className="mt-0.5 text-[11px] text-[#9CA3AF]">Completados</p>
        </div>

        <div className="rounded-2xl border border-[#1F2937] bg-[#0E141B] p-4">
          <div className="flex items-start justify-between">
            <span className="font-display text-3xl font-extrabold tabular-nums text-[#22C55E]">
              {data ? data.whatsappWaitingHuman : '–'}
            </span>
            <span className="h-2.5 w-2.5 rounded-full bg-[#22C55E]" />
          </div>
          <p className="mt-1.5 text-xs font-semibold text-[#F9FAFB]">Chats esperando</p>
          <p className="mt-0.5 text-[11px] text-[#22C55E]">Asesor humano</p>
        </div>
      </section>

      {/* Actividad reciente */}
      <section className="mt-5">
        <h2 className="mb-2.5 text-sm font-bold text-[#F9FAFB]">Actividad reciente</h2>
        <div className="space-y-2">
          {recentChats.length === 0 ? (
            <div className="rounded-2xl border border-[#1F2937] bg-[#0E141B] p-4 text-center text-xs text-[#9CA3AF]">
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
                  className="flex w-full items-center gap-3 rounded-2xl border border-[#1F2937] bg-[#0E141B] px-3.5 py-3 text-left active:bg-[#161E27]"
                >
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#161E27] text-xs font-bold text-[#FFC61A]">
                    {c.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold text-[#F9FAFB]">{c.name}</span>
                      <span className="shrink-0 text-[11px] tabular-nums text-[#9CA3AF]">
                        {fmtAgo(c.lastUserAtMs)}
                      </span>
                    </div>
                    <p className="truncate text-xs text-[#9CA3AF]">{lastMsg}</p>
                  </div>
                  <MessageCircle className="h-4 w-4 shrink-0 text-[#22C55E]" aria-hidden />
                </button>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
