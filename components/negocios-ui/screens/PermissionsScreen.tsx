'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { motion } from 'motion/react';
import { BellRing, Check, MapPin, Navigation } from 'lucide-react';
import {
  getNativeBridge,
  hasAlertsPermission,
  playTestOrderChime,
  requestAlertsPermission,
} from '@/lib/negociosNative';
import { negociosApi, type PortalRestaurant } from '../types';
import { IosButton, IOS_SPRING, iosInputCls, iosLabelCls } from '../IosPrimitives';

const PickerMap = dynamic(() => import('@/components/admin/PlacePickerMap'), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center bg-[#181C21] text-[13px] text-[#8E8E96]">
      Cargando mapa…
    </div>
  ),
});

export function PermissionsScreen({
  restaurant,
  onSaved,
  onNotify,
  onLoading,
}: {
  restaurant: PortalRestaurant;
  onSaved: () => Promise<void>;
  onNotify: (title: string, subtitle?: string, tone?: 'gold' | 'emerald' | 'coral') => void;
  onLoading: (msg: string | null) => void;
}) {
  const [name, setName] = useState(restaurant.name || '');
  const [address, setAddress] = useState(restaurant.address || '');
  const [alertsOk, setAlertsOk] = useState(() => hasAlertsPermission());
  const [loc, setLoc] = useState<{ lat: number; lng: number } | null>(
    restaurant.lat && restaurant.lng ? { lat: restaurant.lat, lng: restaurant.lng } : null
  );
  const [err, setErr] = useState('');

  const allowAlerts = async () => {
    const res = await requestAlertsPermission();
    playTestOrderChime();
    if (res === 'granted' || res === 'unsupported') {
      setAlertsOk(true);
      onNotify(
        'Alertas tipo llamada activas',
        'Sonarán fuerte cuando llegue un pedido.',
        'emerald'
      );
    } else {
      onNotify(
        'Permiso denegado',
        'Activa las notificaciones en Ajustes del teléfono.',
        'coral'
      );
    }
  };

  const getGps = () => {
    setErr('');
    try {
      getNativeBridge()?.requestLocationPermission?.();
    } catch {
      /* ignore */
    }
    if (!navigator.geolocation) {
      setErr('Toca el mapa para marcar dónde está tu local.');
      return;
    }
    onLoading('Obteniendo ubicación GPS…');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        onLoading(null);
        setLoc({ lat: p.coords.latitude, lng: p.coords.longitude });
        onNotify('Ubicación marcada', 'El repartidor llegará directo a tu local.', 'gold');
      },
      () => {
        onLoading(null);
        setErr('No pudimos leer el GPS. Toca directamente tu ubicación en el mapa.');
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  const saveAll = async () => {
    setErr('');
    if (name.trim().length < 2) {
      setErr('Escribe el nombre de tu negocio.');
      return;
    }
    if (!loc) {
      setErr('Marca la ubicación de tu local usando el botón GPS o tocando el mapa.');
      return;
    }
    onLoading('Guardando datos del local…');
    const res = await negociosApi('/api/restaurant/me', {
      action: 'saveProfile',
      profile: {
        name: name.trim(),
        address: address.trim() || 'Riberalta',
        businessType: restaurant.businessType || 'restaurante',
        lat: loc.lat,
        lng: loc.lng,
        hours: restaurant.hours || '11:00 a 22:00',
        prepMinutes: restaurant.prepMinutes || 20,
      },
    });
    onLoading(null);
    if (!res.ok) {
      setErr(res.error || 'No se pudo guardar.');
      return;
    }
    onNotify('¡Listo!', 'Ahora puedes cargar tus productos y fotos.', 'emerald');
    await onSaved();
  };

  return (
    <div className="flex min-h-full flex-col px-5 pb-8 pt-[max(1.25rem,env(safe-area-inset-top))]">
      {/* Encabezado */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={IOS_SPRING}
        className="text-center"
      >
        <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-[#E5B84B]">
          Configuración inicial
        </p>
        <h1 className="mt-2 text-[30px] font-bold tracking-[-0.03em] text-white">Casi listo</h1>
        <p className="mx-auto mt-1.5 max-w-[310px] text-[14.5px] leading-snug text-[#9A9AA2]">
          Completa el nombre, activa las alertas y marca dónde está tu local una sola vez.
        </p>
      </motion.div>

      <div className="mt-5 flex-1 space-y-4">
        {/* Nombre y dirección rápida */}
        <div className="space-y-3 rounded-[22px] border border-white/10 bg-[#141418] p-4">
          <div>
            <label className={iosLabelCls}>Nombre de tu negocio</label>
            <input
              className={`${iosInputCls} !h-[48px]`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              placeholder="Ej: Pollería Doña María"
            />
          </div>
          <div>
            <label className={iosLabelCls}>Dirección o referencia</label>
            <input
              className={`${iosInputCls} !h-[48px]`}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              maxLength={120}
              placeholder="Ej: Av. Nicanor Gonzalo Salvatierra #120"
            />
          </div>
        </div>

        {/* Tarjeta 1: Alertas tipo llamada */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...IOS_SPRING, delay: 0.05 }}
          className={`rounded-[22px] border bg-[#141418] p-4 transition-colors duration-300 ${
            alertsOk ? 'border-[#34D399]/35 bg-[#34D399]/[0.05]' : 'border-white/10'
          }`}
        >
          <div className="flex items-start gap-3.5">
            <motion.div
              animate={alertsOk ? { rotate: 0 } : { rotate: [0, -10, 10, -7, 7, 0] }}
              transition={alertsOk ? undefined : { duration: 1.6, repeat: Infinity, repeatDelay: 2.2 }}
              className={`grid h-11 w-11 shrink-0 place-items-center rounded-full border ${
                alertsOk
                  ? 'border-[#34D399]/40 bg-[#34D399]/18 text-[#34D399]'
                  : 'border-[#E5B84B]/25 bg-[#E5B84B]/14 text-[#E5B84B]'
              }`}
            >
              {alertsOk ? <Check className="h-5.5 w-5.5 stroke-[2.4]" /> : <BellRing className="h-5.5 w-5.5" />}
            </motion.div>
            <div className="min-w-0 flex-1">
              <h2 className="text-[16px] font-bold tracking-[-0.01em] text-white">
                Alertas tipo llamada
              </h2>
              <p className="mt-0.5 text-[13px] leading-snug text-[#9A9AA2]">
                Suena fuerte cuando entra un pedido, incluso si estás cocinando.
              </p>
            </div>
          </div>

          <div className="mt-3.5">
            {alertsOk ? (
              <button
                type="button"
                onClick={allowAlerts}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-[14px] border border-[#34D399]/30 bg-[#34D399]/14 text-[14px] font-semibold text-[#34D399]"
              >
                <Check className="h-4 w-4" /> Alertas activas (toca para probar sonido)
              </button>
            ) : (
              <IosButton onClick={allowAlerts} className="!h-11 !rounded-[14px] !text-[14.5px]">
                <BellRing className="h-4.5 w-4.5" /> Permitir alertas
              </IosButton>
            )}
          </div>
        </motion.div>

        {/* Tarjeta 2: Ubicación única con mapa real */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...IOS_SPRING, delay: 0.1 }}
          className={`rounded-[22px] border bg-[#141418] p-4 transition-colors duration-300 ${
            loc ? 'border-[#E5B84B]/40 bg-[#E5B84B]/[0.04]' : 'border-white/10'
          }`}
        >
          <div className="flex items-start gap-3.5">
            <div
              className={`grid h-11 w-11 shrink-0 place-items-center rounded-full border ${
                loc
                  ? 'border-[#34D399]/40 bg-[#34D399]/18 text-[#34D399]'
                  : 'border-[#E5B84B]/25 bg-[#E5B84B]/14 text-[#E5B84B]'
              }`}
            >
              {loc ? <Check className="h-5.5 w-5.5 stroke-[2.4]" /> : <MapPin className="h-5.5 w-5.5" />}
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-[16px] font-bold tracking-[-0.01em] text-white">
                Ubicación de tu local (una sola vez)
              </h2>
              <p className="mt-0.5 text-[13px] leading-snug text-[#9A9AA2]">
                Usa GPS o toca directamente en el mapa donde está tu puerta.
              </p>
            </div>
          </div>

          <div className="mt-3.5 h-[168px] w-full overflow-hidden rounded-[16px] border border-white/10">
            <PickerMap
              value={loc}
              onChange={(lat, lng) => setLoc({ lat, lng })}
            />
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={getGps}
            className={`mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-[14px] border text-[14px] font-semibold transition-colors ${
              loc
                ? 'border-[#34D399]/35 bg-[#34D399]/12 text-[#34D399]'
                : 'border-white/12 bg-[#1A1A20] text-[#E5B84B]'
            }`}
          >
            {loc ? (
              <>
                <Check className="h-4 w-4" /> Ubicación marcada (actualizar con GPS)
              </>
            ) : (
              <>
                <Navigation className="h-4 w-4" /> Estoy en mi local (usar GPS)
              </>
            )}
          </motion.button>
        </motion.div>

        {err && (
          <p
            role="alert"
            className="rounded-[14px] border border-[#F87171]/35 bg-[#F87171]/10 px-3.5 py-2.5 text-[13.5px] font-medium text-[#FCA5A5]"
          >
            {err}
          </p>
        )}
      </div>

      <div className="mt-5">
        <IosButton onClick={saveAll}>Guardar y empezar</IosButton>
      </div>
    </div>
  );
}
