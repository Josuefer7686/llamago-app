'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Trophy, Star, X, Bike, Car } from 'lucide-react';
import { haptics } from '@/utils/haptics';

interface WeeklyTopDriver {
  rank: number;
  driverId: string;
  displayName: string;
  vehicleType: string;
  completedTrips: number;
  isFeatured: boolean;
}

export function WeeklyTopDriversSheet({ driverId }: { driverId?: string | null }) {
  const [open, setOpen] = useState(false);
  const [top, setTop] = useState<WeeklyTopDriver[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/driver/top-weekly')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active || !d?.ok || !Array.isArray(d.top)) return;
        setTop(d.top);
        setLoaded(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const myEntry = driverId ? top.find((t) => t.driverId === driverId) : null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          haptics.selection();
          setOpen(true);
        }}
        className="pointer-events-auto inline-flex items-center gap-1.5 rounded-2xl border border-gold-primary/40 bg-[#121310]/90 px-3 py-1.5 text-[11px] font-extrabold text-gold-primary shadow-lg backdrop-blur-xl transition active:scale-95"
      >
        <Trophy className="h-3.5 w-3.5 shrink-0" />
        <span>Top Conductores</span>
        {myEntry && (
          <span className="rounded-full bg-gold-primary/20 px-1.5 py-0.5 text-[10px] font-black text-gold-light">
            #{myEntry.rank}
          </span>
        )}
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <div
                onClick={() => {
                  haptics.selection();
                  setOpen(false);
                }}
                className="pointer-events-auto fixed inset-0 z-[999] flex items-end justify-center bg-black/80 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:items-center"
              >
                <motion.div
                  onClick={(e) => e.stopPropagation()}
                  initial={{ y: 40, opacity: 0, scale: 0.97 }}
                  animate={{ y: 0, opacity: 1, scale: 1 }}
                  exit={{ y: 40, opacity: 0, scale: 0.97 }}
                  transition={{ type: 'spring', bounce: 0, duration: 0.32 }}
                  className="flex max-h-[86dvh] w-full max-w-[420px] flex-col overflow-hidden rounded-[28px] border border-white/[0.12] bg-[#0E0F0D] text-white shadow-2xl"
                >
                  {/* Header */}
                  <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-3.5 sm:px-5 sm:py-4">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-gold-primary/40 bg-gold-primary/15 text-gold-primary">
                        <Trophy className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="font-display text-[15px] leading-tight font-black tracking-tight text-white sm:text-base">
                          Top Conductores de la Semana
                        </h2>
                        <p className="mt-0.5 text-[11px] leading-snug text-white/55">
                          Los 3 primeros muestran la insignia ⭐ Conductor Destacado
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        haptics.selection();
                        setOpen(false);
                      }}
                      aria-label="Cerrar ranking"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-white/70 transition active:scale-90"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Contenido */}
                  <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3.5 py-3.5 sm:px-4 sm:py-4">
                {!loaded ? (
                  <p className="py-8 text-center text-xs text-white/50">Cargando ranking semanal…</p>
                ) : top.length === 0 ? (
                  <p className="py-8 text-center text-xs text-white/55">
                    Aún no hay viajes completados esta semana. ¡Sé el #1 hoy!
                  </p>
                ) : (
                  <>
                    {/* Podio Top 3 */}
                    <div className="grid grid-cols-3 gap-2">
                      {top.slice(0, 3).map((d) => {
                        const isMe = d.driverId === driverId;
                        const medal = d.rank === 1 ? '🥇' : d.rank === 2 ? '🥈' : '🥉';
                        const border =
                          d.rank === 1
                            ? 'border-gold-primary/60 bg-gold-primary/[0.10]'
                            : 'border-white/[0.10] bg-white/[0.04]';
                        return (
                          <div
                            key={d.driverId}
                            className={`flex flex-col items-center rounded-2xl border p-2.5 text-center ${border} ${
                              isMe ? 'ring-1 ring-gold-primary' : ''
                            }`}
                          >
                            <span className="text-lg leading-none">{medal}</span>
                            <p className="mt-1.5 w-full truncate text-[12px] font-bold text-white">
                              {d.displayName}
                            </p>
                            <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-gold-primary/20 px-2 py-0.5 text-[10px] font-black tabular-nums text-gold-primary">
                              {d.completedTrips} {d.completedTrips === 1 ? 'viaje' : 'viajes'}
                            </span>
                            <span className="mt-1 inline-flex items-center gap-0.5 text-[9.5px] font-bold text-gold-light">
                              <Star className="h-2.5 w-2.5 fill-gold-primary text-gold-primary" />
                              Destacado
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {/* Lista #4 al #10 */}
                    {top.length > 3 && (
                      <div className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.025]">
                        {top.slice(3).map((d) => {
                          const isMe = d.driverId === driverId;
                          const isAuto = d.vehicleType === 'TAXI_AUTO';
                          return (
                            <div
                              key={d.driverId}
                              className={`flex items-center justify-between px-3.5 py-2.5 ${
                                isMe ? 'bg-gold-primary/10' : ''
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span className="w-6 text-center font-mono text-xs font-black text-white/50">
                                  #{d.rank}
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-bold text-white">
                                    {d.displayName}
                                    {isMe && (
                                      <span className="ml-1.5 rounded bg-gold-primary/20 px-1.5 py-0.5 text-[9px] font-black text-gold-primary">
                                        TÚ
                                      </span>
                                    )}
                                  </p>
                                  <span className="inline-flex items-center gap-1 text-[10px] text-white/50">
                                    {isAuto ? <Car className="h-3 w-3" /> : <Bike className="h-3 w-3" />}
                                    {d.vehicleType === 'BICI' ? 'Bicicleta' : isAuto ? 'Taxi Auto' : 'Mototaxi'}
                                  </span>
                                </div>
                              </div>
                              <span className="shrink-0 text-xs font-extrabold tabular-nums text-gold-primary">
                                {d.completedTrips} {d.completedTrips === 1 ? 'viaje' : 'viajes'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}

                <div className="rounded-2xl border border-gold-primary/25 bg-gold-primary/[0.06] px-3.5 py-2.5 text-[11px] leading-relaxed text-white/75">
                  <strong className="text-gold-primary">💡 Tip:</strong> Conéctate en horas pico (16:00–19:00 y 20:00–23:00) para subir al Top 3 y destacar con estrella ante los pasajeros.
                </div>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}
