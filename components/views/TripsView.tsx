'use client';

import { useAppStore } from '@/store/useAppStore';
import {
  ArrowRight,
  Bike,
  Clock,
  Flag,
  Headphones,
  MapPin,
  MessageSquare,
  Navigation,
  Sparkles,
  Star,
} from 'lucide-react';
import { motion } from 'motion/react';
import { haptics } from '@/utils/haptics';

export const TripsView = () => {
  const { tripsHistory, activeTrip, assignedDriver, role, setActiveTab } = useAppStore();

  const peerName =
    role === 'DRIVER'
      ? activeTrip?.passengerName || 'Pasajero LlamaGO'
      : assignedDriver?.name || activeTrip?.driver?.name || 'Conductor asignado';
  const peerInitials =
    peerName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || 'LG';

  return (
    <div className="w-full h-full bg-[#070807] px-4 py-5 text-white overflow-x-hidden overflow-y-auto no-scrollbar">
      <div className="pt-safe max-w-[430px] mx-auto space-y-5 pb-12">
        {/* Header 2027 */}
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-[26px] font-black tracking-[-0.03em] text-white">
              Mis viajes
            </h2>
            <p className="text-[12px] text-[#A8A8A0]">Seguimiento en vivo y tu historial</p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-[#F5C542]/45 bg-[#F5C542]/12 px-2.5 py-1 text-[11px] font-extrabold text-[#FFEB12]">
            <Sparkles className="h-3 w-3" /> 2027
          </span>
        </div>

        {/* Tarjeta de Viaje Activo Real (solo si hay viaje en curso) */}
        {activeTrip && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="overflow-hidden rounded-[24px] border border-[#FFEB12]/40 bg-gradient-to-br from-[#1E1C11] via-[#141511] to-[#111316] p-4 shadow-[0_14px_34px_rgba(0,0,0,0.45)]"
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFEB12]/16 px-2.5 py-1 text-[11px] font-extrabold text-[#FFEB12]">
                <Navigation className="h-3 w-3" />
                Viaje en curso
              </span>
              <span className="rounded-full border border-white/12 bg-black/40 px-2.5 py-0.5 text-[11px] font-extrabold text-white tabular-nums">
                Bs {activeTrip.price}
              </span>
            </div>

            <div className="mt-3.5 flex items-center gap-3">
              {role === 'PASSENGER' && assignedDriver?.avatar ? (
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full border border-[#FFEB12]/50 bg-[#141511]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={assignedDriver.avatar} alt={peerName} className="h-full w-full object-cover" />
                </div>
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[#F5C542]/45 bg-gradient-to-br from-[#2B2410] to-[#141511] text-sm font-black text-[#FFEB12]">
                  {peerInitials}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-extrabold text-white">{peerName}</p>
                <p className="truncate text-[12px] text-[#B8B8AE]">
                  {activeTrip.pickup?.name || 'Origen'} → {activeTrip.destination?.name || 'Destino'}
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  haptics.selection();
                  setActiveTab('MESSAGES');
                }}
                className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#FFEB12] text-[12.5px] font-extrabold text-[#090A08] active:scale-95 transition"
              >
                <MessageSquare className="h-4 w-4" />
                Abrir chat
              </button>
              <button
                type="button"
                onClick={() => {
                  haptics.selection();
                  setActiveTab('HOME');
                }}
                className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/14 bg-white/[0.06] text-[12.5px] font-bold text-white active:scale-95 transition"
              >
                <MapPin className="h-4 w-4 text-[#FFEB12]" />
                Ver en mapa
              </button>
            </div>
          </motion.div>
        )}

        {/* Historial real */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#8E8E86]">
              Historial reciente
            </p>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#A8A8A0] tabular-nums">
              <Clock className="h-3.5 w-3.5 text-[#FFEB12]" />
              {tripsHistory.length}
            </span>
          </div>

          {tripsHistory.length === 0 ? (
            <div className="rounded-[24px] border border-white/10 bg-[#131411] p-7 text-center space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFEB12]/14 text-[#FFEB12]">
                <Bike className="h-6 w-6" />
              </div>
              <p className="text-sm font-extrabold text-white">Aún no tienes viajes registrados</p>
              <p className="text-xs text-[#A8A8A0]">
                Cuando completes tu primer viaje en LlamaGO aparecerá guardado aquí.
              </p>
              {role === 'PASSENGER' && (
                <button
                  type="button"
                  onClick={() => {
                    haptics.impact();
                    setActiveTab('HOME');
                  }}
                  className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-[#FFEB12] px-5 py-2.5 text-xs font-extrabold text-[#090A08] active:scale-95 transition"
                >
                  Pedir mi primer viaje <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ) : (
            tripsHistory.map((trip, idx) => (
              <motion.div
                key={`${trip.id}-${idx}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-[20px] border border-white/10 bg-[#131411] p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/[0.06] text-[#FFEB12]">
                      <Bike className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-[13.5px] font-extrabold text-white">{trip.driverName}</p>
                      <p className="text-[11px] text-[#9A9A92]">
                        {trip.date} · {trip.time}
                      </p>
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="text-[14.5px] font-black text-[#FFEB12]">Bs {trip.price}</p>
                    <p className="inline-flex items-center gap-0.5 text-[11px] font-bold text-white/85">
                      <Star className="h-3 w-3 fill-[#FFEB12] text-[#FFEB12]" />
                      {trip.driverRating}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-white/8 pt-2.5 text-[12px] text-[#D8D8CE]">
                  <p className="flex items-center gap-2">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#FFEB12]" />
                    <span className="truncate">{trip.pickup}</span>
                  </p>
                  <p className="flex items-center gap-2">
                    <Flag className="h-3.5 w-3.5 shrink-0 text-[#9A9A92]" />
                    <span className="truncate">{trip.destination}</span>
                  </p>
                </div>
              </motion.div>
            ))
          )}
        </div>

        {/* Soporte oficial 24/7 real */}
        <a
          href="https://wa.me/59173996252?text=Hola%20LlamaGO,%20necesito%20ayuda%20con%20un%20viaje"
          target="_blank"
          rel="noopener noreferrer"
          className="flex w-full items-center gap-3 rounded-[20px] border border-white/10 bg-[#131411] p-3.5 text-left active:scale-[0.98] transition"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFEB12]/14 text-[#FFEB12]">
            <Headphones className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-extrabold text-white">¿Necesitas ayuda?</p>
            <p className="text-[11.5px] text-[#A8A8A0]">Soporte 24/7 · WhatsApp +591 73996252</p>
          </div>
          <ArrowRight className="h-4 w-4 text-[#A8A8A0]" />
        </a>
      </div>
    </div>
  );
};
