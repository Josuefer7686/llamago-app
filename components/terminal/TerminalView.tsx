'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import { AnimatePresence, motion } from 'motion/react';
import {
  ShoppingBag,
  MapPin,
  Loader2,
  CheckCircle2,
  XCircle,
  Navigation,
  Home,
  Briefcase,
  ChevronDown,
  MessageCircle,
  Phone,
  Clock,
  Camera,
  X,
  Star,
  QrCode,
  Sparkles,
  Map as MapIcon,
} from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { useDevErrandStore } from '@/store/useDevErrandStore';
import { useRegion } from '@/hooks/useRegion';
import { haptics } from '@/utils/haptics';
import { ERRAND_LABELS, type ErrandCategory, type ErrandStatus } from '@/lib/errands';
import { errandsApi, errandsService, type ErrandOrderWeb } from '@/services/errandsService';
import type { DeliveryVehicleChoice } from '@/components/shared/DeliveryVehiclePicker';
import { MapPicker } from '@/components/passenger/MapPicker';

const WAIT_TIPS = [
  '🚲 En bicicleta no se gasta gasolina y ahorras hasta Bs 6 en tramos cortos.',
  '📸 Apenas llegue a la tienda, el repartidor te envía una foto en vivo al chat.',
  '⏱️ Tienes 5 minutos de espera gratis en tienda; luego suma solo Bs 1 cada 3 min.',
  '🚩 Si algo no te cuadra, toca el botón Reportar en el chat y lo revisamos al toque.',
  '💳 El repartidor te manda su QR personal al chat para que pagues sin complicarte.',
];

function IosRadialSpinner({ size = 24 }: { size?: number }) {
  return (
    <span
      className="relative inline-block shrink-0"
      style={{ width: size, height: size }}
      aria-hidden
    >
      {Array.from({ length: 12 }).map((_, i) => (
        <span
          key={i}
          className="absolute left-1/2 top-0 h-[28%] w-[9%] -translate-x-1/2 rounded-full bg-gold-primary"
          style={{
            transformOrigin: `50% ${size / 2}px`,
            transform: `translateX(-50%) rotate(${i * 30}deg)`,
            opacity: 0.18 + ((i + 1) / 12) * 0.82,
            animation: `iosSpinFade 1s linear ${(-1 + i / 12).toFixed(2)}s infinite`,
          }}
        />
      ))}
      <style>{`@keyframes iosSpinFade { 0% { opacity: 1; } 100% { opacity: 0.18; } }`}</style>
    </span>
  );
}

const MapView = dynamic(() => import('@/components/map/MapComponent'), { ssr: false });

interface SavedPlaceItem {
  id: string;
  label: string;
  address: string;
  kind: 'home' | 'work' | 'other';
  lat?: number;
  lng?: number;
}

const PLACES_KEY = 'llamago_saved_places_v1';

const CATEGORIES: { id: ErrandCategory; label: string; placeholder: string }[] = [
  { id: 'SHOPPING', label: 'Comprar algo', placeholder: '1 pollo entero y gaseosa 2L' },
  { id: 'PICKUP_DROP', label: 'Recoger / enviar', placeholder: 'Recoger unas llaves y traerlas' },
  { id: 'CUSTOM', label: 'Otro favor', placeholder: 'Comprar paracetamol en farmacia' },
];

const STEPS: { key: string; label: string; activeFor: ErrandStatus[]; doneFor: ErrandStatus[] }[] = [
  {
    key: 'accepted',
    label: 'Aceptado',
    activeFor: ['AWAITING_BASE_QR', 'VERIFYING_BASE', 'GOING_TO_PLACE'],
    doneFor: ['AT_PLACE', 'DELIVERING', 'DELIVERED'],
  },
  {
    key: 'place',
    label: 'En el lugar',
    activeFor: ['AT_PLACE'],
    doneFor: ['DELIVERING', 'DELIVERED'],
  },
  {
    key: 'delivering',
    label: 'En camino',
    activeFor: ['DELIVERING'],
    doneFor: ['DELIVERED'],
  },
  {
    key: 'done',
    label: 'Entregado',
    activeFor: ['DELIVERED'],
    doneFor: [],
  },
];

/**
 * Pantallas 01, 02 y 03 — LlamaGO Mandados sobre el mapa en tiempo real:
 * - 01: Mapa de fondo + sheet iOS compacto para elegir vehículo, categoría, presupuesto obligatorio en compras y GPS real
 * - 02: Mapa a pantalla completa con píldora superior tocable ("Mandado en curso · Ver resumen ▾"), chip de espera y tarjeta compacta del repartidor
 * - 03: Sheet desplegable (Portal z-[999]) con stepper, detalles del pedido, desglose en Bs enteros y badge de foto verificada
 */
export const TerminalView = () => {
  const { user, currentLocation, setCurrentLocation, setActiveTab } = useAppStore();
  const regionNow = useRegion();
  const isDev = process.env.NODE_ENV === 'development';

  const devErrand = useDevErrandStore((s) => s.errand);
  const createDevErrand = useDevErrandStore((s) => s.createDevErrand);
  const cancelDevErrand = useDevErrandStore((s) => s.cancelDevErrand);
  const requestOpenErrandChat = useDevErrandStore((s) => s.requestOpenErrandChat);

  const [vehicle, setVehicle] = useState<DeliveryVehicleChoice>('BICI');
  const [category, setCategory] = useState<ErrandCategory>('SHOPPING');
  const [description, setDescription] = useState('');
  const [storeName, setStoreName] = useState('');
  const [openStore, setOpenStore] = useState(true);
  const [budgetBs, setBudgetBs] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('Mi ubicación actual (GPS)');
  const [deliveryCoords, setDeliveryCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsConfirmed, setGpsConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [realErrand, setRealErrand] = useState<ErrandOrderWeb | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [pickingOnMap, setPickingOnMap] = useState(false);
  const [tipIndex, setTipIndex] = useState(0);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    const t = window.setInterval(() => {
      setTipIndex((i) => (i + 1) % WAIT_TIPS.length);
    }, 4500);
    return () => window.clearInterval(t);
  }, []);

  const [savedPlaces, setSavedPlaces] = useState<SavedPlaceItem[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(PLACES_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const sync = () => {
      try {
        const raw = localStorage.getItem(PLACES_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) setSavedPlaces(parsed);
      } catch {}
    };
    window.addEventListener('llamago:saved-places-updated', sync);
    return () => window.removeEventListener('llamago:saved-places-updated', sync);
  }, []);

  useEffect(() => {
    if (!user?.id || user.id.startsWith('dev-tester-')) return;
    return errandsService.subscribePassengerActiveErrand(user.id, (ord) => {
      setRealErrand(ord);
    });
  }, [user?.id]);

  // Ubicación GPS real (Capacitor Geolocation o navegador + calle legible)
  const captureCurrentGps = async () => {
    if (locatingGps) return;
    setLocatingGps(true);
    setError('');
    haptics.selection();

    const getCoords = async (): Promise<{ lat: number; lng: number }> => {
      const cap = (window as unknown as {
        Capacitor?: {
          isNativePlatform?: () => boolean;
          Plugins?: {
            Geolocation?: {
              getCurrentPosition: (opts?: Record<string, unknown>) => Promise<{ coords: { latitude: number; longitude: number } }>;
            };
          };
        };
      }).Capacitor;

      if (cap?.isNativePlatform?.() && cap.Plugins?.Geolocation) {
        const pos = await cap.Plugins.Geolocation.getCurrentPosition({
          enableHighAccuracy: true,
          timeout: 12000,
        });
        return { lat: pos.coords.latitude, lng: pos.coords.longitude };
      }

      return await new Promise((resolve, reject) => {
        if (!navigator.geolocation) {
          reject(new Error('Sin GPS'));
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
          (err) => reject(err),
          { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
        );
      });
    };

    try {
      const coords = await getCoords();
      setDeliveryCoords(coords);
      setGpsConfirmed(true);
      setCurrentLocation({ lat: coords.lat, lng: coords.lng, name: 'Mi ubicación', address: '' });

      let label = `Mi ubicación GPS (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`;
      try {
        const r = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=json&lat=${coords.lat}&lon=${coords.lng}&zoom=18&addressdetails=1`,
          { headers: { 'Accept-Language': 'es' } }
        );
        if (r.ok) {
          const d = await r.json();
          const road = d?.address?.road || d?.address?.pedestrian || d?.address?.neighbourhood;
          if (road) label = `${road} (GPS)`;
        }
      } catch {}

      setDeliveryAddress(label);
      haptics.success();
    } catch {
      haptics.error();
      setError('Activa el GPS de tu teléfono para ubicar tu dirección exacta.');
    } finally {
      setLocatingGps(false);
    }
  };

  const handleSubmit = async () => {
    const cleanDesc = description.trim();
    if (cleanDesc.length < 4) {
      setError('Escribe qué necesitas (mínimo 4 letras).');
      return;
    }
    const parsedBudget = Number(budgetBs);
    const hasBudget = Number.isFinite(parsedBudget) && parsedBudget > 0;
    if (category === 'SHOPPING' && !hasBudget) {
      setError('En "Comprar algo" debes indicar un presupuesto aproximado en Bs.');
      return;
    }
    if (!openStore && storeName.trim().length < 2) {
      setError('Escribe el nombre de la tienda o activa "Cualquier tienda".');
      return;
    }

    setError('');
    haptics.impact();

    const lat = deliveryCoords?.lat ?? currentLocation?.lat ?? regionNow.center.lat;
    const lng = deliveryCoords?.lng ?? currentLocation?.lng ?? regionNow.center.lng;
    const finalStore = openStore ? 'Cualquier tienda cercana' : storeName.trim();

    // En LlamaGO Dev (cuentas tester): usa el store compartido Pasajero <-> Conductor sin tocar producción
    if (isDev && user?.id?.startsWith('dev-tester-')) {
      createDevErrand({
        vehicle,
        category,
        description: cleanDesc,
        storeName: finalStore,
        openStore,
        deliveryAddress: deliveryAddress.trim() || 'Mi ubicación actual (GPS)',
        deliveryLat: lat,
        deliveryLng: lng,
        budgetBs: hasBudget ? Math.round(parsedBudget) : null,
        passengerName: user.name || 'Pasajero Tester',
      });
      haptics.success();
      return;
    }

    setSubmitting(true);
    const res = await errandsApi('create', {
      category,
      description: cleanDesc,
      estimatedBudgetBs: hasBudget ? Math.round(parsedBudget) : null,
      preferredVehicle: vehicle,
      storePlace: { name: finalStore, isOpenLocation: openStore },
      deliveryPlace: { lat, lng, name: deliveryAddress.trim() || 'Mi ubicación actual (GPS)' },
    });
    setSubmitting(false);

    if (!res.ok) {
      haptics.error();
      setError(res.error || 'No se pudo solicitar el mandado.');
      return;
    }
    haptics.success();
    if (res.order) setRealErrand(res.order);
  };

  // Unificar vista activa (prueba cerrada Dev o mandado real Firestore)
  const active = isDev && devErrand
    ? {
        isDevSim: true,
        id: devErrand.id,
        status: devErrand.status,
        vehicle: devErrand.vehicle,
        description: devErrand.description,
        storeName: devErrand.storeName,
        deliveryAddress: devErrand.deliveryAddress,
        budgetBs: devErrand.budgetBs,
        baseFeeBs: devErrand.baseFeeBs,
        waitMinutes: devErrand.waitMinutes,
        waitFeeBs: devErrand.waitFeeBs,
        totalBs: devErrand.baseFeeBs + devErrand.waitFeeBs,
        driverName: devErrand.driverName,
        driverPhone: '',
        driverVehicleLabel: devErrand.driverVehicle === 'BICI' ? 'Bicicleta' : 'Mototaxi',
        driverRating: devErrand.driverRating,
        hasArrivalPhoto: Boolean(devErrand.arrivalPhoto),
        unread: devErrand.unreadForPassenger,
      }
    : realErrand
    ? {
        isDevSim: false,
        id: realErrand.id,
        status: realErrand.status,
        vehicle: (realErrand.preferredVehicle === 'BICI' ? 'BICI' : 'MOTOTAXI') as DeliveryVehicleChoice,
        description: realErrand.description,
        storeName: realErrand.storePlace?.name || 'Lugar indicado',
        deliveryAddress: realErrand.deliveryPlace?.name || 'Mi ubicación',
        budgetBs: realErrand.estimatedBudgetBs ?? null,
        baseFeeBs: realErrand.baseFeeBs,
        waitMinutes: realErrand.waitMinutes ?? 0,
        waitFeeBs: realErrand.waitFeeBs ?? 0,
        totalBs: realErrand.currentTotalBs || realErrand.baseFeeBs,
        driverName: realErrand.driverName || 'Repartidor LlamaGO',
        driverPhone: realErrand.driverPhone || '',
        driverVehicleLabel: realErrand.driverVehicleType === 'BICI' ? 'Bicicleta' : 'Mototaxi',
        driverRating: 4.9,
        hasArrivalPhoto: Boolean(realErrand.arrivalPhoto),
        unread: 0,
      }
    : null;

  const openChatInMessages = () => {
    haptics.selection();
    setSummaryOpen(false);
    requestOpenErrandChat(true);
    setActiveTab('MESSAGES');
  };

  const handleCancelActive = async () => {
    if (!active || cancelling) return;
    haptics.impact();
    if (active.isDevSim) {
      cancelDevErrand();
      setSummaryOpen(false);
      return;
    }
    setCancelling(true);
    const r = await errandsApi('cancel', { errandId: active.id, reason: 'Cancelado por el pasajero' });
    setCancelling(false);
    if (r.ok) {
      setRealErrand(null);
      setSummaryOpen(false);
    }
  };

  const currentCat = CATEGORIES.find((c) => c.id === category) || CATEGORIES[0];
  const basePrice = vehicle === 'BICI' ? 8 : 12;

  return (
    <div className="relative flex h-full w-full flex-col justify-between overflow-hidden bg-[#070807] text-white">
      {/* MAPA REAL A PANTALLA COMPLETA DE FONDO */}
      <div className="absolute inset-0 z-0">
        <MapView />
      </div>

      {/* ================================================================ */}
      {/* PANTALLA 02 — MANDADO EN VIVO SOBRE EL MAPA                      */}
      {/* ================================================================ */}
      {active ? (
        <>
          {/* Píldora flotante superior pegada limpiamente bajo el switch superior -> abre Pantalla 03 */}
          <div className="pointer-events-none relative z-10 px-3 pt-2.5 space-y-1.5">
            <div className="mx-auto w-full max-w-[420px] space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  haptics.selection();
                  setSummaryOpen(true);
                }}
                className="pointer-events-auto flex w-full items-center justify-between gap-2.5 rounded-2xl border border-white/14 bg-[#11120F]/92 px-3 py-2 text-left shadow-xl backdrop-blur-2xl transition active:scale-[0.985]"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gold-primary/15 text-gold-primary">
                    <ShoppingBag className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 leading-tight">
                    <p className="truncate text-[12.5px] font-black text-white">Mandado en curso</p>
                    <p className="inline-flex items-center gap-0.5 text-[10.5px] font-semibold text-white/60">
                      <span>Ver resumen</span>
                      <ChevronDown className="h-3 w-3" />
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full border border-gold-primary/45 bg-gold-primary/15 px-2.5 py-1 text-xs font-black tabular-nums text-gold-primary">
                  Bs {active.totalBs}
                </span>
              </button>

              {/* Chip flotante de estado / reloj de espera */}
              <div className="pointer-events-auto inline-flex max-w-full items-center gap-2 rounded-2xl border border-white/12 bg-[#11120F]/85 px-3 py-2 text-xs shadow-lg backdrop-blur-xl">
                {active.status === 'SEARCHING_DRIVER' ? (
                  <>
                    <IosRadialSpinner size={15} />
                    <span className="truncate font-bold text-white/90">
                      Buscando repartidor ({active.vehicle === 'BICI' ? 'Bicicleta' : 'Mototaxi'})…
                    </span>
                  </>
                ) : active.status === 'AT_PLACE' ? (
                  <>
                    <Clock className="h-3.5 w-3.5 shrink-0 text-gold-primary" />
                    <div className="min-w-0 leading-tight">
                      <p className="truncate text-[11.5px] font-extrabold text-white">Comprando en el lugar</p>
                      <p className="truncate text-[10.5px] text-white/65">
                        {active.waitMinutes} min (5 min gratis · +Bs 1 c/3 min)
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <span className="h-2 w-2 shrink-0 rounded-full bg-gold-primary animate-pulse" />
                    <span className="truncate font-bold text-white/90">
                      {ERRAND_LABELS[active.status]}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Tarjeta inferior compacta estilo iOS (SIN chat incrustado) */}
          <div className="pointer-events-none relative z-10 mt-auto px-3.5 pb-[max(0.85rem,env(safe-area-inset-bottom))]">
            <motion.div
              initial={{ y: 30, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              className="pointer-events-auto mx-auto w-full max-w-[420px] rounded-[26px] border border-white/12 bg-[#11120F]/95 p-4 shadow-2xl backdrop-blur-2xl space-y-3"
            >
              {active.status === 'SEARCHING_DRIVER' ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-gold-primary/35 bg-gold-primary/10">
                      <span className="absolute inset-0 rounded-2xl bg-gold-primary/15 animate-ping" />
                      <IosRadialSpinner size={24} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14.5px] font-black text-white">Buscando repartidor cercano</p>
                      <p className="truncate text-xs text-white/60">
                        {active.description} · Base Bs {active.baseFeeBs}
                      </p>
                    </div>
                  </div>

                  {/* Tips y consejos animados estilo iOS */}
                  <div className="min-h-[46px] overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 flex items-center">
                    <AnimatePresence mode="wait">
                      <motion.p
                        key={tipIndex}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.28 }}
                        className="text-[11.5px] leading-snug text-white/80"
                      >
                        {WAIT_TIPS[tipIndex]}
                      </motion.p>
                    </AnimatePresence>
                  </div>

                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={() => void handleCancelActive()}
                    className="flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-2xl border border-rose-500/35 bg-rose-500/12 px-4 py-3 text-xs font-extrabold text-rose-300 transition active:scale-[0.98]"
                  >
                    <XCircle className="h-4 w-4 shrink-0" />
                    <span>{cancelling ? 'Cancelando…' : 'Cancelar mandado'}</span>
                  </button>
                </div>
              ) : active.status === 'AWAITING_BASE_QR' || active.status === 'VERIFYING_BASE' ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-gold-primary/45 bg-[#221F12] text-xs font-black text-gold-primary">
                        {active.driverName.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-extrabold text-white">{active.driverName}</p>
                        <p className="text-[11px] text-white/60">
                          ★ {active.driverRating.toFixed(1)} · {active.driverVehicleLabel}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 text-xs font-black text-gold-primary">
                      {active.budgetBs ? `Presup. Bs ${active.budgetBs}` : `Base Bs ${active.baseFeeBs}`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 rounded-2xl border border-gold-primary/30 bg-gold-primary/10 px-3 py-2.5 text-[11.5px] text-white/90">
                    <QrCode className="h-5 w-5 shrink-0 text-gold-primary" />
                    <span>
                      {active.status === 'VERIFYING_BASE'
                        ? 'Comprobante enviado al chat. Esperando que el repartidor lo confirme.'
                        : 'El repartidor envió su QR al chat. Descárgalo, paga y sube tu comprobante ahí mismo.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={openChatInMessages}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gold-primary py-3 text-xs font-black text-[#070807] active:scale-[0.98]"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>
                      {active.status === 'VERIFYING_BASE'
                        ? 'Abrir chat del mandado'
                        : 'Ver QR y subir comprobante en el chat'}
                    </span>
                  </button>
                </>
              ) : active.status === 'DELIVERED' ? (
                <div className="space-y-3 text-center">
                  <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
                  <div>
                    <p className="text-base font-black text-white">¡Mandado entregado!</p>
                    <p className="text-xs text-white/60">
                      Total servicio: Bs {active.totalBs} · {active.driverName}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      haptics.selection();
                      if (active.isDevSim) cancelDevErrand();
                      else setRealErrand(null);
                    }}
                    className="w-full rounded-2xl bg-gold-primary py-3 text-xs font-black text-[#070807] active:scale-[0.98]"
                  >
                    Listo · Pedir otro mandado
                  </button>
                </div>
              ) : (
                <>
                  {/* Tarjeta exacta a Pantalla 02: avatar + nombre + estado + Total + Mensajes / Llamar */}
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-gold-primary/45 bg-gradient-to-br from-[#2B2410] to-[#141511] text-sm font-black text-gold-primary">
                      {active.driverName
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((w) => w[0]?.toUpperCase())
                        .join('') || 'LG'}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-extrabold text-white">{active.driverName}</p>
                      <p className="inline-flex items-center gap-1 text-xs text-white/65">
                        <Star className="h-3 w-3 fill-gold-primary text-gold-primary" />
                        <span>{active.driverRating.toFixed(1)}</span>
                        <span>· {active.driverVehicleLabel}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-white/[0.08] pt-2.5 text-xs">
                    <span className="font-bold text-gold-primary">
                      {active.status === 'AT_PLACE'
                        ? 'Comprando tu pedido'
                        : active.status === 'DELIVERING'
                        ? 'En camino a entregarte'
                        : 'Yendo al lugar'}
                    </span>
                    <span className="font-extrabold tabular-nums text-white">Total: Bs {active.totalBs}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={openChatInMessages}
                      className="relative flex items-center justify-center gap-2 rounded-2xl border border-white/12 bg-white/[0.07] py-2.5 text-xs font-extrabold text-white transition active:scale-[0.97]"
                    >
                      <MessageCircle className="h-4 w-4 text-white" />
                      <span>Mensajes</span>
                      {active.unread > 0 && (
                        <span className="absolute -top-1 right-2 h-2.5 w-2.5 rounded-full bg-gold-primary ring-2 ring-[#11120F]" />
                      )}
                    </button>
                    {active.driverPhone ? (
                      <a
                        href={`tel:${active.driverPhone}`}
                        className="flex items-center justify-center gap-2 rounded-2xl border border-white/12 bg-white/[0.07] py-2.5 text-xs font-extrabold text-white transition active:scale-[0.97]"
                      >
                        <Phone className="h-4 w-4 text-white" />
                        <span>Llamar</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          haptics.selection();
                          setSummaryOpen(true);
                        }}
                        className="flex items-center justify-center gap-2 rounded-2xl border border-white/12 bg-white/[0.07] py-2.5 text-xs font-extrabold text-white transition active:scale-[0.97]"
                      >
                        <ShoppingBag className="h-4 w-4 text-gold-primary" />
                        <span>Ver resumen</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </motion.div>
          </div>

          {/* ================================================================ */}
          {/* PANTALLA 03 — SHEET DESPLEGABLE "RESUMEN DE TU MANDADO"          */}
          {/* ================================================================ */}
          {typeof document !== 'undefined' &&
            createPortal(
              <AnimatePresence>
                {summaryOpen && (
                  <div
                    onClick={() => setSummaryOpen(false)}
                    className="fixed inset-0 z-[999] flex items-end justify-center bg-black/75 p-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:items-center"
                  >
                    <motion.div
                      onClick={(e) => e.stopPropagation()}
                      initial={{ y: 40, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      exit={{ y: 40, opacity: 0 }}
                      transition={{ type: 'spring', bounce: 0, duration: 0.3 }}
                      className="flex max-h-[86dvh] w-full max-w-[420px] flex-col overflow-hidden rounded-[28px] border border-white/12 bg-[#11120F] text-white shadow-2xl"
                    >
                      {/* Grab handle + Header */}
                      <div className="shrink-0 px-4 pt-2.5 pb-3 border-b border-white/[0.08]">
                        <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-white/20" />
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-base font-black text-white">Resumen de tu mandado</h3>
                          <button
                            type="button"
                            onClick={() => setSummaryOpen(false)}
                            aria-label="Cerrar resumen"
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.08] text-white/70 active:scale-90"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {/* Cuerpo scrolleable */}
                      <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-4 py-4">
                        {/* Stepper de 4 estados */}
                        <div className="grid grid-cols-4 gap-1 text-center">
                          {STEPS.map((st) => {
                            const isDone = st.doneFor.includes(active.status);
                            const isCurrent = st.activeFor.includes(active.status);
                            return (
                              <div key={st.key} className="flex flex-col items-center gap-1">
                                <span
                                  className={`flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-black ${
                                    isDone
                                      ? 'border-gold-primary bg-gold-primary text-[#070807]'
                                      : isCurrent
                                      ? 'border-gold-primary bg-gold-primary/20 text-gold-primary ring-2 ring-gold-primary/30'
                                      : 'border-white/20 bg-white/[0.04] text-white/40'
                                  }`}
                                >
                                  {isDone ? '✓' : isCurrent ? '●' : ''}
                                </span>
                                <span
                                  className={`text-[10px] leading-tight font-bold ${
                                    isCurrent ? 'text-gold-primary' : isDone ? 'text-white/85' : 'text-white/45'
                                  }`}
                                >
                                  {st.label}
                                </span>
                              </div>
                            );
                          })}
                        </div>

                        {/* Detalles del mandado */}
                        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2 text-xs">
                          <p className="text-[10px] font-extrabold uppercase tracking-wider text-white/50">
                            Detalles del mandado
                          </p>
                          <div className="flex justify-between gap-3">
                            <span className="text-white/55 shrink-0">Pedido:</span>
                            <span className="text-right font-bold text-white">{active.description}</span>
                          </div>
                          <div className="flex justify-between gap-3">
                            <span className="text-white/55 shrink-0">Lugar:</span>
                            <span className="text-right font-bold text-white">{active.storeName}</span>
                          </div>
                          <div className="flex justify-between gap-3">
                            <span className="text-white/55 shrink-0">Entrega:</span>
                            <span className="text-right font-bold text-white">{active.deliveryAddress}</span>
                          </div>
                          {active.budgetBs != null && (
                            <div className="flex justify-between gap-3">
                              <span className="text-white/55 shrink-0">Presupuesto compra:</span>
                              <span className="text-right font-extrabold text-gold-primary">Bs {active.budgetBs}</span>
                            </div>
                          )}
                        </div>

                        {/* Desglose transparente en Bs enteros */}
                        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2 text-xs">
                          <div className="flex justify-between gap-2">
                            <span className="text-white/65">
                              Base {active.vehicle === 'BICI' ? 'Mandado Bici' : 'Mandado Moto'}:
                            </span>
                            <span className="font-bold tabular-nums text-white">Bs {active.baseFeeBs}</span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-white/65">Espera (5 min gratis, +Bs 1 c/3 min):</span>
                            <span className="font-bold tabular-nums text-white">Bs {active.waitFeeBs}</span>
                          </div>
                          <div className="flex justify-between gap-2 border-t border-white/10 pt-2 text-sm font-black">
                            <span className="text-white">Total servicio:</span>
                            <span className="tabular-nums text-gold-primary">Bs {active.totalBs}</span>
                          </div>
                        </div>

                        {/* Tira verde de foto verificada */}
                        {active.hasArrivalPhoto && (
                          <button
                            type="button"
                            onClick={openChatInMessages}
                            className="flex w-full items-center gap-2 rounded-2xl border border-emerald-400/35 bg-emerald-500/12 px-3.5 py-2.5 text-left text-xs font-extrabold text-emerald-300 active:scale-[0.98]"
                          >
                            <Camera className="h-4 w-4 shrink-0" />
                            <span>Foto en vivo verificada en el chat →</span>
                          </button>
                        )}
                      </div>
                    </motion.div>
                  </div>
                )}
              </AnimatePresence>,
              document.body
            )}
        </>
      ) : pickingOnMap ? (
        <MapPicker
          onCancel={() => setPickingOnMap(false)}
          onConfirm={(dest) => {
            setDeliveryCoords({ lat: dest.lat, lng: dest.lng });
            setDeliveryAddress(dest.address || dest.name || 'Punto elegido en el mapa');
            setGpsConfirmed(true);
            setPickingOnMap(false);
            haptics.success();
          }}
        />
      ) : (
        /* ================================================================ */
        /* PANTALLA 01 — PEDIR MANDADO (SOBRE EL MAPA REAL)                 */
        /* ================================================================ */
        <div className="pointer-events-none relative z-10 mt-auto w-full px-2.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <motion.div
            initial={{ y: 36, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ type: 'spring', bounce: 0, duration: 0.34 }}
            className="pointer-events-auto mx-auto flex max-h-[68dvh] w-full max-w-[430px] flex-col overflow-hidden rounded-[28px] border border-white/14 bg-[#11120F]/94 shadow-[0_-10px_40px_rgba(0,0,0,0.65)] backdrop-blur-2xl"
          >
            {/* Grab handle */}
            <div className="shrink-0 pt-2.5 pb-1">
              <div className="mx-auto h-1 w-10 rounded-full bg-white/20" />
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3.5 pt-1.5 pb-4 no-scrollbar">
              {/* Grid 2 columnas exacto a Pantalla 01: Mototaxi vs Mandado Bici NUEVO */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    haptics.selection();
                    setVehicle('MOTOTAXI');
                  }}
                  className={`flex flex-col justify-between rounded-2xl border p-3 text-left transition active:scale-[0.98] ${
                    vehicle === 'MOTOTAXI'
                      ? 'border-gold-primary bg-gold-primary/[0.11]'
                      : 'border-white/12 bg-white/[0.04]'
                  }`}
                >
                  <div>
                    <p className="text-[13.5px] font-black text-white">Mototaxi</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-white/60">Tradicional y rápido</p>
                  </div>
                  <p className="mt-2.5 text-xs font-extrabold text-gold-primary">Base Bs 12</p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    haptics.selection();
                    setVehicle('BICI');
                  }}
                  className={`flex flex-col justify-between rounded-2xl border p-3 text-left transition active:scale-[0.98] ${
                    vehicle === 'BICI'
                      ? 'border-gold-primary bg-gold-primary/[0.11]'
                      : 'border-white/12 bg-white/[0.04]'
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-1">
                      <p className="text-[13.5px] font-black text-white">Bicicleta</p>
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-400 px-1.5 py-0.5 text-[8.5px] font-black uppercase text-[#070807]">
                        <Sparkles className="h-2.5 w-2.5" /> NUEVO
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-white/60">
                      Más barato en distancias cortas
                    </p>
                  </div>
                  <p className="mt-2.5 text-xs font-extrabold text-emerald-300">Base Bs 8</p>
                </button>
              </div>

              {/* 3 píldoras de categoría */}
              <div className="grid grid-cols-3 gap-1.5">
                {CATEGORIES.map((c) => {
                  const activeCat = category === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        haptics.selection();
                        setCategory(c.id);
                      }}
                      className={`rounded-full border px-2 py-2 text-[11px] font-extrabold transition active:scale-95 ${
                        activeCat
                          ? 'border-gold-primary bg-gold-primary text-[#070807]'
                          : 'border-white/12 bg-white/[0.05] text-white/80'
                      }`}
                    >
                      {c.label}
                    </button>
                  );
                })}
              </div>

              {/* Qué necesitas */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-white/75">
                  {category === 'SHOPPING' ? '¿Qué necesitas comprar?' : '¿Qué necesitas?'}
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={currentCat.placeholder}
                  className="h-11 w-full rounded-xl border border-white/12 bg-[#181915] px-3.5 text-[14px] text-white placeholder:text-white/35 focus:border-gold-primary/70 focus:outline-none"
                />
              </div>

              {/* Fila compacta: Presupuesto (obligatorio en Comprar algo) + Switch Cualquier tienda */}
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 items-end gap-2">
                  <div className="space-y-1">
                    <label className="block truncate text-[10.5px] font-bold text-white/75">
                      {category === 'SHOPPING' ? 'Presupuesto obligatorio (Bs)' : 'Presupuesto (opcional)'}
                    </label>
                    <div className="flex h-11 items-center gap-1.5 rounded-xl border border-white/12 bg-[#181915] px-3 focus-within:border-gold-primary/70">
                      <span className="text-xs font-extrabold text-gold-primary">Bs</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        value={budgetBs}
                        onChange={(e) => setBudgetBs(e.target.value)}
                        placeholder={category === 'SHOPPING' ? '65' : '0'}
                        className="w-full bg-transparent text-sm font-bold text-white placeholder:text-white/30 focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={openStore}
                    onClick={() => {
                      haptics.selection();
                      setOpenStore((v) => !v);
                    }}
                    className="flex h-11 items-center justify-between gap-1.5 rounded-xl border border-white/12 bg-[#181915] px-2.5"
                  >
                    <span className="text-[10.5px] leading-tight font-bold text-white/90 text-left">
                      Cualquier tienda
                    </span>
                    <span
                      className={`relative inline-flex h-5 w-8 shrink-0 items-center rounded-full transition-colors ${
                        openStore ? 'bg-gold-primary' : 'bg-white/20'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                          openStore ? 'translate-x-4' : 'translate-x-0.5'
                        }`}
                      />
                    </span>
                  </button>
                </div>

                {!openStore && (
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="Nombre del local (ej. Mercado Central, Farmacia…)"
                    className="h-10 w-full rounded-xl border border-white/12 bg-[#181915] px-3 text-[13px] text-white placeholder:text-white/35 focus:border-gold-primary/70 focus:outline-none"
                  />
                )}
              </div>

              {/* Ubicación de entrega con GPS real + Elegir en el mapa + Lugares guardados */}
              <div className="space-y-1.5">
                <div className="flex items-stretch gap-1.5">
                  <button
                    type="button"
                    disabled={locatingGps}
                    onClick={() => void captureCurrentGps()}
                    className={`flex h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border px-3 text-left text-xs font-bold transition active:scale-[0.985] ${
                      gpsConfirmed
                        ? 'border-emerald-400/45 bg-emerald-500/10 text-emerald-200'
                        : 'border-white/12 bg-[#181915] text-white/90'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {locatingGps ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-gold-primary" />
                      ) : (
                        <MapPin className="h-4 w-4 shrink-0 text-gold-primary" />
                      )}
                      <span className="truncate">
                        {locatingGps ? 'Ubicando tu GPS…' : deliveryAddress}
                      </span>
                    </span>
                    <Navigation className="h-3.5 w-3.5 shrink-0 text-gold-primary" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      haptics.selection();
                      setPickingOnMap(true);
                    }}
                    className="flex h-11 shrink-0 items-center gap-1 rounded-xl border border-gold-primary/35 bg-gold-primary/10 px-2.5 text-[11px] font-extrabold text-gold-primary transition active:scale-95"
                  >
                    <MapIcon className="h-3.5 w-3.5 shrink-0" />
                    <span>Mapa</span>
                  </button>
                </div>

                {savedPlaces.length > 0 && (
                  <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                    {savedPlaces.map((sp) => {
                      const Icon = sp.kind === 'home' ? Home : sp.kind === 'work' ? Briefcase : MapPin;
                      return (
                        <button
                          key={sp.id}
                          type="button"
                          onClick={() => {
                            haptics.selection();
                            setDeliveryAddress(`${sp.label} · ${sp.address}`);
                            if (typeof sp.lat === 'number' && typeof sp.lng === 'number') {
                              setDeliveryCoords({ lat: sp.lat, lng: sp.lng });
                              setGpsConfirmed(true);
                            }
                          }}
                          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/12 bg-white/[0.05] px-2.5 py-1 text-[11px] font-bold text-white/85"
                        >
                          <Icon className="h-3 w-3 text-gold-primary" /> {sp.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {error && (
                <p className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-xs font-semibold text-rose-200">
                  {error}
                </p>
              )}

              {/* CTA Dorado grande */}
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmit()}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gold-primary px-4 py-3 text-[13.5px] font-black text-[#070807] shadow-[0_8px_24px_-6px_rgba(252,234,13,0.5)] transition active:scale-[0.98] disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{submitting ? 'Solicitando…' : `Pedir mandado · Base Bs ${basePrice}`}</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
};
