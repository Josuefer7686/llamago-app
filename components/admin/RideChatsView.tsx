'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, MapPin, MessageSquareText, RefreshCw, Search } from 'lucide-react';
import type { RideChatThread } from '@/app/api/admin/ride-chats/route';

type FilterId = 'ALL' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';

const ACTIVE_STATUSES = new Set([
  'PENDING',
  'SEARCHING',
  'ACCEPTED',
  'GOING_TO_PASSENGER',
  'ARRIVED',
  'IN_PROGRESS',
]);

function fmtTimeBo(ms: number): string {
  if (!ms) return '';
  const d = new Date(ms - 4 * 3600 * 1000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function fmtShortDateBo(ms: number): string {
  if (!ms) return '';
  const d = new Date(ms - 4 * 3600 * 1000);
  const day = String(d.getUTCDate()).padStart(2, '0');
  const mon = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${day}/${mon} ${fmtTimeBo(ms)}`;
}

function statusBadge(status: string): { label: string; cls: string } {
  if (status === 'COMPLETED') {
    return { label: 'Finalizado', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
  }
  if (status === 'CANCELLED') {
    return { label: 'Cancelado', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' };
  }
  if (status === 'IN_PROGRESS') {
    return { label: 'En viaje', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' };
  }
  if (status === 'GOING_TO_PASSENGER' || status === 'ACCEPTED' || status === 'ARRIVED') {
    return { label: 'En camino', cls: 'bg-[#FFC61A]/15 text-[#FFC61A] border-[#FFC61A]/30' };
  }
  return { label: status, cls: 'bg-white/10 text-white/75 border-white/15' };
}

export function RideChatsView({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [threads, setThreads] = useState<RideChatThread[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<FilterId>('ALL');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');

  const load = useCallback(
    async (fresh = false) => {
      setLoading(true);
      setError('');
      try {
        const r = await fetch(`/api/admin/ride-chats${fresh ? '?fresh=1' : ''}`, { cache: 'no-store' });
        if (r.status === 401) {
          onUnauthorized();
          return;
        }
        const j = await r.json();
        if (!j?.ok) {
          setError(j?.error || 'No se pudieron cargar los chats.');
          return;
        }
        const list = Array.isArray(j.threads) ? (j.threads as RideChatThread[]) : [];
        setThreads(list);
      } catch {
        setError('Sin conexión con el servidor.');
      } finally {
        setLoading(false);
      }
    },
    [onUnauthorized],
  );

  useEffect(() => {
    let active = true;
    fetch('/api/admin/ride-chats', { cache: 'no-store' })
      .then(async (r) => {
        if (!active) return;
        if (r.status === 401) {
          onUnauthorized();
          return;
        }
        const j = await r.json();
        if (!active) return;
        if (!j?.ok) {
          setError(j?.error || 'No se pudieron cargar los chats.');
          return;
        }
        setThreads(Array.isArray(j.threads) ? (j.threads as RideChatThread[]) : []);
      })
      .catch(() => {
        if (active) setError('Sin conexión con el servidor.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [onUnauthorized]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return threads.filter((t) => {
      if (filter === 'ACTIVE' && !ACTIVE_STATUSES.has(t.status)) return false;
      if (filter === 'COMPLETED' && t.status !== 'COMPLETED') return false;
      if (filter === 'CANCELLED' && t.status !== 'CANCELLED') return false;
      if (!q) return true;
      return (
        t.passengerName.toLowerCase().includes(q) ||
        t.driverName.toLowerCase().includes(q) ||
        t.rideId.toLowerCase().includes(q) ||
        t.messages.some((m) => m.text.toLowerCase().includes(q))
      );
    });
  }, [threads, filter, query]);

  const active = useMemo(
    () => threads.find((t) => t.rideId === selectedId) || null,
    [threads, selectedId],
  );

  const filterChips: { id: FilterId; label: string }[] = [
    { id: 'ALL', label: 'Todos' },
    { id: 'ACTIVE', label: 'En curso' },
    { id: 'COMPLETED', label: 'Finalizados' },
    { id: 'CANCELLED', label: 'Cancelados' },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl">
      <header className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#F9FAFB]">Chats de viajes</h1>
          <p className="text-xs text-[#9CA3AF]">
            Conversaciones entre pasajero y conductor ordenadas cronológicamente (hora Bolivia)
          </p>
        </div>
        <button
          type="button"
          onClick={() => load(true)}
          disabled={loading}
          className="flex h-10 items-center gap-2 rounded-xl border border-[#1F2937] bg-[#0E141B] px-3 text-xs font-semibold text-[#F9FAFB] active:bg-[#161E27] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden />
          Actualizar
        </button>
      </header>

      {error ? (
        <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-[340px_1fr]">
        {/* Columna izquierda: Lista de conversaciones */}
        <section
          className={`flex flex-col overflow-hidden rounded-2xl border border-[#1F2937] bg-[#0E141B] ${
            active ? 'hidden md:flex' : 'flex'
          } md:h-[calc(100dvh-180px)]`}
        >
          <div className="border-b border-[#1F2937] p-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]"
                aria-hidden
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar nombre, ID o texto…"
                className="h-10 w-full rounded-xl border border-[#1F2937] bg-[#05080B] pl-9 pr-3 text-sm text-[#F9FAFB] placeholder:text-[#6B7280] focus:border-[#FFC61A] focus:outline-none"
              />
            </div>

            <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-0.5">
              {filterChips.map((chip) => {
                const isActive = filter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setFilter(chip.id)}
                    className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                      isActive
                        ? 'border-[#FFC61A]/40 bg-[#FFC61A]/15 text-[#FFC61A]'
                        : 'border-[#1F2937] bg-[#05080B] text-[#9CA3AF]'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 divide-y divide-[#1F2937] overflow-y-auto">
            {loading && threads.length === 0 ? (
              <p className="py-12 text-center text-xs text-[#9CA3AF]">Cargando chats…</p>
            ) : filtered.length === 0 ? (
              <p className="py-12 text-center text-xs text-[#9CA3AF]">No hay chats con este filtro.</p>
            ) : (
              filtered.map((t) => {
                const badge = statusBadge(t.status);
                const last = t.messages[t.messages.length - 1];
                const isSelected = t.rideId === selectedId;
                return (
                  <button
                    key={t.rideId}
                    type="button"
                    onClick={() => setSelectedId(t.rideId)}
                    className={`w-full px-3.5 py-3 text-left transition-colors ${
                      isSelected ? 'bg-[#161E27]' : 'hover:bg-[#131A22]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate text-sm font-bold text-[#F9FAFB]">{t.passengerName}</p>
                      <span className="shrink-0 text-[11px] tabular-nums text-[#9CA3AF]">
                        {fmtShortDateBo(t.lastMessageAtMs)}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[#FFC61A]/90">
                      Conductor: {t.driverName}
                    </p>
                    <p className="mt-1 truncate text-xs text-[#9CA3AF]">
                      {last
                        ? `${last.sender === 'DRIVER' ? 'Conductor: ' : 'Pasajero: '}${last.text}`
                        : 'Sin mensajes'}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                      <span className="text-[11px] tabular-nums text-[#6B7280]">
                        {t.messageCount} msj · Bs {t.price.toFixed(t.price % 1 === 0 ? 0 : 2)}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Columna derecha: Conversación tipo chat */}
        <section
          className={`flex flex-col overflow-hidden rounded-2xl border border-[#1F2937] bg-[#0B1116] ${
            active ? 'flex' : 'hidden md:flex'
          } h-[calc(100dvh-210px)] md:h-[calc(100dvh-180px)]`}
        >
          {!active ? (
            <div className="grid flex-1 place-items-center p-8 text-center">
              <div>
                <MessageSquareText className="mx-auto mb-3 h-10 w-10 text-[#374151]" aria-hidden />
                <p className="text-sm font-semibold text-[#F9FAFB]">Elige un viaje</p>
                <p className="mt-1 text-xs text-[#9CA3AF]">
                  Aquí verás los mensajes ordenados como un chat real entre pasajero y conductor.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Header del chat */}
              <div className="flex items-center gap-3 border-b border-[#1F2937] bg-[#0E141B] px-3 py-3 md:px-4">
                <button
                  type="button"
                  onClick={() => setSelectedId('')}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#1F2937] text-[#F9FAFB] md:hidden"
                  aria-label="Volver a la lista de chats"
                >
                  <ChevronLeft className="h-5 w-5" aria-hidden />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-extrabold text-[#F9FAFB]">
                      {active.passengerName}
                    </p>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        statusBadge(active.status).cls
                      }`}
                    >
                      {statusBadge(active.status).label}
                    </span>
                  </div>
                  <p className="truncate text-xs text-[#9CA3AF]">
                    Con <span className="font-semibold text-[#FFC61A]">{active.driverName}</span> ·{' '}
                    Bs {active.price.toFixed(active.price % 1 === 0 ? 0 : 2)}
                  </p>
                </div>
                <span className="hidden shrink-0 font-mono text-[10px] text-[#6B7280] sm:inline">
                  {active.rideId}
                </span>
              </div>

              {/* Resumen corto de ruta */}
              {(active.pickupName || active.destinationName) && (
                <div className="flex items-center gap-2 border-b border-[#1F2937] bg-[#090D12] px-4 py-2 text-[11px] text-[#9CA3AF]">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-[#FFC61A]" aria-hidden />
                  <span className="truncate">
                    {active.pickupName || 'Origen'} → {active.destinationName || 'Destino'}
                  </span>
                </div>
              )}

              {/* Mensajes en burbujas */}
              <div className="flex-1 space-y-2.5 overflow-y-auto px-3 py-4 md:px-5">
                {active.messages.map((m) => {
                  const isDriver = m.sender === 'DRIVER';
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${isDriver ? 'items-end' : 'items-start'}`}
                    >
                      <span className="mb-1 px-1 text-[10px] font-semibold text-[#9CA3AF]">
                        {isDriver ? `Conductor · ${active.driverName}` : `Pasajero · ${active.passengerName}`}
                      </span>
                      <div
                        className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                          isDriver
                            ? 'rounded-tr-sm border border-[#FFC61A]/35 bg-[#FFC61A]/15 text-[#FEF9C3]'
                            : 'rounded-tl-sm border border-[#243040] bg-[#161E27] text-[#F9FAFB]'
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words">{m.text}</p>
                        <p
                          className={`mt-1 text-right text-[10px] tabular-nums ${
                            isDriver ? 'text-[#FFC61A]/75' : 'text-[#9CA3AF]'
                          }`}
                        >
                          {fmtShortDateBo(m.createdAtMs)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Pie informativo (solo lectura) */}
              <div className="border-t border-[#1F2937] bg-[#0E141B] px-4 py-2.5 text-center text-[11px] text-[#6B7280]">
                Solo lectura · Izquierda: Pasajero · Derecha: Conductor
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
