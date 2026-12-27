'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Bell, Camera, MapPin, Mic, ShieldCheck } from 'lucide-react';

const DISCLOSURE_KEY = 'llamago_permissions_disclosure_2027_v1';

/**
 * Pantalla de Divulgación Prominente de Permisos (cumplimiento Google Play Store y Apple App Store).
 * Se muestra al abrir dentro de la app nativa Capacitor (o la primera vez si el usuario aún no la vio),
 * explicando con claridad cada permiso ANTES de que el sistema operativo muestre el diálogo nativo.
 */
export function PermissionsDisclosureModal() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isNative = Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());
    if (!isNative) return;
    try {
      if (localStorage.getItem(DISCLOSURE_KEY) !== '1') {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setOpen(true);
      }
    } catch {}
  }, []);

  const handleAccept = () => {
    try {
      localStorage.setItem(DISCLOSURE_KEY, '1');
    } catch {}
    setOpen(false);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[200] flex items-end justify-center bg-black/80 p-4 pb-safe backdrop-blur-md sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label="Aviso importante de permisos"
        >
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            className="w-full max-w-sm rounded-[28px] border border-[#F5C542]/40 bg-[#11120E] p-5 text-white shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFEB12]/16 text-[#FFEB12]">
                <ShieldCheck className="h-6 w-6" />
              </span>
              <div>
                <h2 className="font-display text-lg font-black leading-tight text-white">
                  Permisos de LlamaGO
                </h2>
                <p className="text-[11.5px] text-[#A8A8A0]">
                  Te avisamos para qué usamos cada permiso
                </p>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              {[
                {
                  icon: MapPin,
                  title: 'Ubicación (solo en uso)',
                  desc: 'Para mostrar tu posición en el mapa, calcular tarifas reales y conectar conductores cercanos. No rastreamos tu ubicación en segundo plano.',
                },
                {
                  icon: Mic,
                  title: 'Micrófono (llamadas en vivo)',
                  desc: 'Solo cuando haces o contestas una llamada directa de máximo 10 minutos con tu conductor o pasajero. No se graba audio.',
                },
                {
                  icon: Camera,
                  title: 'Cámara y galería',
                  desc: 'Para subir tu foto de perfil, comprobantes QR de recarga o documentos de verificación.',
                },
                {
                  icon: Bell,
                  title: 'Notificaciones',
                  desc: 'Para avisarte al instante cuando un conductor acepta tu viaje, llega a tu puerta o entra un mensaje.',
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="flex items-start gap-3 rounded-2xl border border-white/10 bg-[#181915] p-3"
                  >
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#FFEB12]/14 text-[#FFEB12]">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="font-extrabold text-white">{item.title}</p>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#B8B8AE]">{item.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleAccept}
              className="w-full min-h-12 rounded-2xl bg-[#FFEB12] text-sm font-black text-[#090A08] shadow-lg shadow-[#FFEB12]/20 active:scale-[0.98] transition"
            >
              Entendido, continuar
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
