'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { motion } from 'motion/react';
import {
  Camera,
  ChevronRight,
  Clock,
  ExternalLink,
  KeyRound,
  LocateFixed,
  LogOut,
  MapPin,
  Megaphone,
  MessageCircle,
  ShoppingBag,
  Timer,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import { DELIVERY_CATEGORIES } from '@/lib/delivery';
import { compressToLimit } from '@/lib/imageUtils';
import { getNativeBridge, openWhatsAppChat } from '@/lib/negociosNative';
import {
  negociosApi,
  uiKindOf,
  type BusinessUiKind,
  type PortalRestaurant,
} from '../types';
import {
  DarkMiniMap,
  IosButton,
  IosSheet,
  IOS_SPRING,
  OfficialLlamaLogo,
  iosInputCls,
} from '../IosPrimitives';

const PickerMap = dynamic(() => import('@/components/admin/PlacePickerMap'), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center bg-[#181C21] text-[13px] text-[#8E8E96]">
      Cargando mapa…
    </div>
  ),
});

export function BusinessScreen({
  restaurant,
  ownerPhone,
  onChanged,
  onLogout,
  onOpenAds,
  onLoading,
  onNotify,
}: {
  restaurant: PortalRestaurant;
  ownerPhone: string;
  onChanged: () => Promise<void>;
  onLogout: () => Promise<void>;
  onOpenAds: () => void;
  onLoading: (msg: string | null) => void;
  onNotify: (title: string, subtitle?: string, tone?: 'gold' | 'emerald' | 'coral') => void;
}) {
  const [kind, setKind] = useState<BusinessUiKind>(() => uiKindOf(restaurant));
  const [name, setName] = useState(restaurant.name || '');
  const [phone, setPhone] = useState(restaurant.phone || ownerPhone || '');
  const [address, setAddress] = useState(restaurant.address || '');
  const [description, setDescription] = useState(restaurant.description || '');
  const [hours, setHours] = useState(restaurant.hours || '11:00 a 22:00');
  const [prepMinutes, setPrepMinutes] = useState(String(restaurant.prepMinutes || 20));
  const [minOrder, setMinOrder] = useState(restaurant.minOrder ? String(restaurant.minOrder) : '');
  const [category, setCategory] = useState(restaurant.category || 'Almuerzos');
  const [loc, setLoc] = useState<{ lat: number; lng: number } | null>(
    restaurant.lat && restaurant.lng ? { lat: restaurant.lat, lng: restaurant.lng } : null
  );

  const [sheet, setSheet] = useState<'photos' | 'map' | 'password' | 'logout' | null>(null);
  const [pwOld, setPwOld] = useState('');
  const [pwNext, setPwNext] = useState('');
  const [pwErr, setPwErr] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const saveProfile = async (overrideLoc?: { lat: number; lng: number }) => {
    setErr('');
    if (name.trim().length < 2) {
      setErr('Escribe el nombre de tu negocio.');
      return;
    }
    const targetLoc = overrideLoc || loc;
    setBusy(true);
    onLoading('Guardando cambios…');
    const res = await negociosApi('/api/restaurant/me', {
      action: 'saveProfile',
      profile: {
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        description: description.trim(),
        hours: hours.trim(),
        prepMinutes: Number(prepMinutes) || 20,
        minOrder: minOrder === '' ? '' : Number(minOrder.replace(',', '.')),
        businessType: kind === 'store' ? 'tienda' : 'restaurante',
        businessLabel: restaurant.businessLabel || '',
        category,
        lat: targetLoc?.lat || 0,
        lng: targetLoc?.lng || 0,
      },
    });
    setBusy(false);
    onLoading(null);

    if (!res.ok) {
      setErr(res.error || 'No se pudo guardar.');
      return;
    }
    onNotify('Cambios guardados', 'Actualizado en tiempo real.', 'emerald');
    await onChanged();
  };

  const uploadPhoto = async (field: 'cover' | 'logo', file?: File) => {
    if (!file) return;
    onLoading(field === 'cover' ? 'Subiendo foto del local…' : 'Subiendo logo…');
    try {
      const dataUrl = await compressToLimit(
        file,
        field === 'cover' ? 1100 : 700,
        field === 'cover' ? 200_000 : 120_000
      );
      const res = await negociosApi('/api/restaurant/me', { action: 'setPhoto', field, data: dataUrl });
      onLoading(null);
      if (!res.ok) {
        onNotify('No se pudo subir', res.error || 'Prueba con otra foto.', 'coral');
        return;
      }
      onNotify(
        field === 'cover' ? 'Foto del local actualizada' : 'Logo actualizado',
        undefined,
        'emerald'
      );
      setSheet(null);
      await onChanged();
    } catch {
      onLoading(null);
      onNotify('Imagen inválida', 'Prueba con otra foto desde tu galería.', 'coral');
    }
  };

  const readGps = () => {
    try {
      getNativeBridge()?.requestLocationPermission?.();
    } catch {
      /* ignore */
    }
    if (!navigator.geolocation) {
      onNotify('Sin GPS', 'Toca el punto directamente en el mapa.', 'coral');
      return;
    }
    onLoading('Obteniendo ubicación…');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        onLoading(null);
        setLoc({ lat: p.coords.latitude, lng: p.coords.longitude });
        onNotify('GPS listo', 'Toca “Confirmar ubicación” para guardar.', 'gold');
      },
      () => {
        onLoading(null);
        onNotify('No pudimos leer GPS', 'Toca el punto directamente en el mapa.', 'coral');
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  const handleChangePassword = async () => {
    setPwErr('');
    if (!pwOld || pwNext.length < 6) {
      setPwErr('La nueva contraseña debe tener mínimo 6 caracteres.');
      return;
    }
    onLoading('Cambiando contraseña…');
    const res = await negociosApi('/api/restaurant/me', {
      action: 'changePassword',
      oldPassword: pwOld,
      newPassword: pwNext,
    });
    onLoading(null);
    if (!res.ok) {
      setPwErr(res.error || 'No se pudo cambiar la contraseña.');
      return;
    }
    setPwOld('');
    setPwNext('');
    setSheet(null);
    onNotify('Contraseña actualizada', 'Guárdala en un lugar seguro.', 'emerald');
  };

  return (
    <div className="px-5 pb-32 pt-[max(1.25rem,env(safe-area-inset-top))]">
      {/* Encabezado con logotipo oficial */}
      <header className="mb-4 flex items-center justify-between border-b border-white/[0.07] pb-3.5">
        <h1 className="text-[28px] font-bold tracking-[-0.03em] text-white">Mi negocio</h1>
        <OfficialLlamaLogo size={36} rounded="rounded-full" />
      </header>

      {/* Foto de portada + logo circular superpuesto */}
      <div className="relative mb-9">
        <div className="relative h-[164px] w-full overflow-hidden rounded-[20px] border border-white/10 bg-[#141418]">
          {restaurant.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={restaurant.coverUrl}
              alt="Portada del negocio"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-[#8E8E96]">
              <Camera className="h-8 w-8 text-[#E5B84B]/80" />
              <span className="text-[13.5px]">Sube una foto de tu local por fuera</span>
            </div>
          )}
          <div
            aria-hidden
            className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-black/15"
          />
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            onClick={() => setSheet('photos')}
            className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-white/18 bg-black/68 px-3 py-1.5 text-[12.5px] font-semibold text-white backdrop-blur-md"
          >
            <Camera className="h-3.5 w-3.5" /> Cambiar fotos
          </motion.button>
        </div>

        {/* Logo circular */}
        <button
          type="button"
          onClick={() => setSheet('photos')}
          aria-label="Cambiar logo"
          className="absolute -bottom-7 left-3.5 h-[72px] w-[72px] overflow-hidden rounded-full border-[3px] border-[#0B0B0D] bg-[#16161B] shadow-[0_10px_28px_rgba(0,0,0,0.6)] ring-1 ring-[#E5B84B]/45"
        >
          {restaurant.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={restaurant.logoUrl}
              alt="Logo del negocio"
              className="h-full w-full object-cover"
            />
          ) : (
            <OfficialLlamaLogo size={72} rounded="rounded-full" className="shadow-none" />
          )}
        </button>
      </div>

      {/* Campos del negocio */}
      <div className="space-y-4">
        {/* Tipo de negocio: Restaurante | Tienda */}
        <div>
          <p className="mb-1.5 block text-[13px] font-medium text-[#9A9AA2]">Tipo de negocio</p>
          <div className="relative grid grid-cols-2 rounded-[16px] border border-white/10 bg-[#141418] p-1">
            {(
              [
                { id: 'restaurant', label: 'Restaurante', icon: UtensilsCrossed },
                { id: 'store', label: 'Tienda', icon: ShoppingBag },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = kind === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setKind(id)}
                  className={`relative z-10 flex h-10 items-center justify-center gap-2 rounded-[12px] text-[14px] font-bold transition-colors ${
                    active ? 'text-[#0B0B0D]' : 'text-[#C8C8CE]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="business-type-pill"
                      transition={IOS_SPRING}
                      className="absolute inset-0 -z-10 rounded-[12px] bg-gradient-to-b from-[#F2CE72] to-[#E0AF3E]"
                    />
                  )}
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-[13px] font-medium text-[#9A9AA2]">
            Nombre del negocio
          </label>
          <input
            className={`${iosInputCls} !h-[50px]`}
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej: Pollería Doña María"
          />
        </div>

        {kind === 'restaurant' && (
          <div>
            <label className="mb-1.5 block text-[13px] font-medium text-[#9A9AA2]">
              Categoría principal
            </label>
            <select
              className={`${iosInputCls} !h-[50px]`}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {DELIVERY_CATEGORIES.filter((c) => c !== 'Todos').map((c) => (
                <option key={c} value={c} className="bg-[#141418] text-white">
                  {c}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-[13px] font-medium text-[#9A9AA2]">
            WhatsApp para clientes
          </label>
          <div className="flex h-[50px] items-center gap-2.5 rounded-[16px] border border-white/10 bg-[#141418] pl-4 pr-2 focus-within:border-[#E5B84B]/70">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#25D366]/18 text-[#25D366]">
              <MessageCircle className="h-4 w-4 fill-[#25D366]/20" />
            </span>
            <input
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="7XXXXXXX"
              className="h-full flex-1 bg-transparent text-[16px] text-white outline-none"
            />
            {phone.replace(/\D/g, '').length >= 8 && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                onClick={() => openWhatsAppChat(phone)}
                className="inline-flex h-8.5 shrink-0 items-center gap-1 rounded-[10px] bg-[#25D366]/18 px-2.5 text-[12px] font-bold text-[#4ADE80]"
              >
                Probar <ExternalLink className="h-3.5 w-3.5" />
              </motion.button>
            )}
          </div>
          <p className="mt-1.5 text-[12px] leading-snug text-[#8E8E96]">
            Para que los clientes te escriban directo por WhatsApp si tienen dudas.
          </p>
        </div>

        <div>
          <label className="mb-1.5 block text-[13px] font-medium text-[#9A9AA2]">
            Dirección o referencia
          </label>
          <input
            className={`${iosInputCls} !h-[50px]`}
            value={address}
            maxLength={120}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Ej: Frente a la plaza principal"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-[13px] font-medium text-[#9A9AA2]">
            Frase corta (opcional)
          </label>
          <input
            className={`${iosInputCls} !h-[50px]`}
            value={description}
            maxLength={160}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ej: El mejor pollo crocante de Riberalta"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-[13px] font-medium text-[#9A9AA2]">Horario</label>
          <div className="flex h-[50px] items-center gap-3 rounded-[16px] border border-white/10 bg-[#141418] px-4 focus-within:border-[#E5B84B]/70">
            <Clock className="h-4.5 w-4.5 shrink-0 text-[#9A9AA2]" />
            <input
              value={hours}
              maxLength={40}
              onChange={(e) => setHours(e.target.value)}
              placeholder="11:00 a 22:00"
              className="h-full flex-1 bg-transparent text-[16px] text-white outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1.5 block text-[13px] font-medium text-[#9A9AA2]">
              Preparación (min)
            </label>
            <div className="flex h-[50px] items-center gap-2.5 rounded-[16px] border border-white/10 bg-[#141418] px-3.5">
              <Timer className="h-4.5 w-4.5 shrink-0 text-[#9A9AA2]" />
              <input
                inputMode="numeric"
                value={prepMinutes}
                onChange={(e) => setPrepMinutes(e.target.value)}
                className="h-full w-full bg-transparent text-[16px] text-white outline-none"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-[13px] font-medium text-[#9A9AA2]">
              Pedido mínimo (Bs)
            </label>
            <div className="flex h-[50px] items-center gap-2.5 rounded-[16px] border border-white/10 bg-[#141418] px-3.5">
              <Wallet className="h-4.5 w-4.5 shrink-0 text-[#9A9AA2]" />
              <input
                inputMode="decimal"
                value={minOrder}
                onChange={(e) => setMinOrder(e.target.value)}
                placeholder="Sin mínimo"
                className="h-full w-full bg-transparent text-[15.5px] text-white placeholder:text-[#7E7E85] outline-none"
              />
            </div>
          </div>
        </div>

        {/* Mini mapa + botón cambiar ubicación */}
        <div className="flex items-center gap-3 rounded-[18px] border border-white/10 bg-[#141418] p-2.5">
          <DarkMiniMap className="h-[58px] w-[108px] shrink-0 !rounded-[12px]" />
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => setSheet('map')}
            className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[12px] border border-white/12 bg-[#1B1B22] px-3 text-[13px] font-semibold text-white"
          >
            <MapPin className="h-4 w-4 shrink-0 text-[#E5B84B]" />
            <span className="truncate">
              {loc ? 'Cambiar ubicación en el mapa' : 'Marcar ubicación en el mapa'}
            </span>
          </motion.button>
        </div>

        {err && (
          <p
            role="alert"
            className="rounded-[14px] border border-[#F87171]/35 bg-[#F87171]/10 px-3.5 py-2.5 text-[13.5px] font-medium text-[#FCA5A5]"
          >
            {err}
          </p>
        )}

        <IosButton
          onClick={() => void saveProfile()}
          disabled={busy}
          className="!h-[52px] !rounded-[16px]"
        >
          Guardar cambios
        </IosButton>

        {/* Lista agrupada estilo iOS */}
        <div className="overflow-hidden rounded-[18px] border border-white/10 bg-[#141418]">
          <motion.button
            type="button"
            whileTap={{ backgroundColor: 'rgba(255,255,255,0.06)' }}
            onClick={onOpenAds}
            className="flex h-[54px] w-full items-center justify-between border-b border-white/[0.07] px-4 text-left"
          >
            <span className="flex items-center gap-3 text-[15px] font-medium text-white">
              <Megaphone className="h-4.5 w-4.5 text-[#9A9AA2]" />
              Publicidad opcional (aparecer primero)
            </span>
            <ChevronRight className="h-4.5 w-4.5 text-[#7E7E85]" />
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ backgroundColor: 'rgba(255,255,255,0.06)' }}
            onClick={() => {
              setPwErr('');
              setSheet('password');
            }}
            className="flex h-[54px] w-full items-center justify-between px-4 text-left"
          >
            <span className="flex items-center gap-3 text-[15px] font-medium text-white">
              <KeyRound className="h-4.5 w-4.5 text-[#9A9AA2]" />
              Cambiar contraseña
            </span>
            <ChevronRight className="h-4.5 w-4.5 text-[#7E7E85]" />
          </motion.button>
        </div>

        <IosButton
          variant="danger"
          onClick={() => setSheet('logout')}
          className="!h-[50px] !rounded-[16px]"
        >
          <LogOut className="h-4.5 w-4.5" /> Cerrar sesión
        </IosButton>
      </div>

      {/* Sheet real: Subir foto portada / logo */}
      <IosSheet open={sheet === 'photos'} onClose={() => setSheet(null)} title="Fotos de tu negocio">
        <div className="space-y-3 pb-2">
          <label className="flex h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-[16px] bg-gradient-to-b from-[#F2CE72] to-[#E0AF3E] text-[15.5px] font-bold text-[#0B0B0D] active:scale-[0.98]">
            <Camera className="h-5 w-5" /> Foto de tu local por fuera (portada)
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                void uploadPhoto('cover', e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
          <label className="flex h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-[16px] border border-white/14 bg-[#1C1C22] text-[15.5px] font-semibold text-white active:scale-[0.98]">
            <Camera className="h-5 w-5 text-[#F2CE72]" /> Logo o letrero del negocio
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                void uploadPhoto('logo', e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
          <IosButton variant="ghost" onClick={() => setSheet(null)}>
            Cancelar
          </IosButton>
        </div>
      </IosSheet>

      {/* Sheet real: Mapa interactivo Leaflet + GPS */}
      <IosSheet
        open={sheet === 'map'}
        onClose={() => setSheet(null)}
        title="Ubicación de tu local"
      >
        <div className="mb-3 h-56 w-full overflow-hidden rounded-[18px] border border-white/10">
          <PickerMap value={loc} onChange={(lat, lng) => setLoc({ lat, lng })} />
        </div>
        <p className="mb-3 text-[13px] text-[#9A9AA2]">
          Toca tu puerta en el mapa o usa el GPS si estás en tu local ahora.
        </p>
        <div className="space-y-2.5 pb-1">
          <IosButton variant="ghost" onClick={readGps} className="!h-12 !text-[14.5px]">
            <LocateFixed className="h-4.5 w-4.5 text-[#F2CE72]" /> Estoy en mi local (usar GPS)
          </IosButton>
          <IosButton
            disabled={!loc}
            onClick={() => {
              setSheet(null);
              if (loc) void saveProfile(loc);
            }}
          >
            Confirmar ubicación
          </IosButton>
        </div>
      </IosSheet>

      {/* Sheet real: Cambiar contraseña */}
      <IosSheet
        open={sheet === 'password'}
        onClose={() => setSheet(null)}
        title="Cambiar contraseña"
      >
        <div className="space-y-3 pb-2">
          <p className="text-[13px] text-[#9A9AA2]">
            Entras con tu celular +591 {ownerPhone}.
          </p>
          <input
            type="password"
            autoComplete="current-password"
            placeholder="Contraseña actual"
            value={pwOld}
            onChange={(e) => setPwOld(e.target.value)}
            className={iosInputCls}
          />
          <input
            type="password"
            autoComplete="new-password"
            placeholder="Contraseña nueva (mín. 6)"
            value={pwNext}
            onChange={(e) => setPwNext(e.target.value)}
            className={iosInputCls}
          />
          {pwErr && <p className="text-[13.5px] font-medium text-[#FCA5A5]">{pwErr}</p>}
          <IosButton onClick={() => void handleChangePassword()}>Actualizar contraseña</IosButton>
        </div>
      </IosSheet>

      {/* Sheet real: Cerrar sesión */}
      <IosSheet open={sheet === 'logout'} onClose={() => setSheet(null)} title="¿Cerrar sesión?">
        <p className="mb-5 text-[15px] text-[#A3A3AB]">
          Podrás volver a entrar cuando quieras con tu número de celular y contraseña.
        </p>
        <div className="space-y-2.5">
          <IosButton
            variant="danger"
            onClick={() => {
              setSheet(null);
              void onLogout();
            }}
          >
            Sí, cerrar sesión
          </IosButton>
          <IosButton variant="ghost" onClick={() => setSheet(null)}>
            Cancelar
          </IosButton>
        </div>
      </IosSheet>
    </div>
  );
}
