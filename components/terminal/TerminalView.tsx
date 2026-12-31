'use client';

import { useEffect, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { useRegion } from '@/hooks/useRegion';
import {
  ShoppingBag,
  Package,
  Sparkles,
  MapPin,
  Loader2,
  CheckCircle2,
  XCircle,
  Navigation,
  Home,
  Briefcase,
  ArrowLeft,
} from 'lucide-react';
import { motion } from 'motion/react';
import { haptics } from '@/utils/haptics';
import { ERRAND_LABELS, type ErrandCategory } from '@/lib/errands';
import { errandsApi, errandsService, type ErrandOrderWeb } from '@/services/errandsService';
import { DeliveryVehiclePicker, type DeliveryVehicleChoice } from '@/components/shared/DeliveryVehiclePicker';

interface SavedPlaceItem {
  id: string;
  label: string;
  address: string;
  kind: 'home' | 'work' | 'other';
  lat?: number;
  lng?: number;
}

const PLACES_KEY = 'llamago_saved_places_v1';

const CATEGORIES: { id: ErrandCategory; label: string; icon: typeof ShoppingBag; placeholder: string }[] = [
  {
    id: 'SHOPPING',
    label: 'Comprar algo',
    icon: ShoppingBag,
    placeholder: 'Ej: 1 pollo entero en Pollos Kiki y una gaseosa 2L',
  },
  {
    id: 'PICKUP_DROP',
    label: 'Recoger / enviar',
    icon: Package,
    placeholder: 'Ej: Recoger unas llaves en casa de mi mamá y traérmelas',
  },
  {
    id: 'CUSTOM',
    label: 'Otro favor',
    icon: Sparkles,
    placeholder: 'Ej: Comprar paracetamol en farmacia de turno',
  },
];

export const TerminalView = () => {
  const { user, currentLocation, setActiveTransportMode } = useAppStore();
  const regionNow = useRegion();

  const [category, setCategory] = useState<ErrandCategory>('SHOPPING');
  const [vehicle, setVehicle] = useState<DeliveryVehicleChoice>('MOTOTAXI');
  const [description, setDescription] = useState('');
  const [storeName, setStoreName] = useState('');
  const [openStore, setOpenStore] = useState(false);
  const [deliveryAddress, setDeliveryAddress] = useState('Mi ubicación actual');
  const [deliveryCoords, setDeliveryCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [budgetBs, setBudgetBs] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [activeErrand, setActiveErrand] = useState<ErrandOrderWeb | null>(null);
  const [cancelling, setCancelling] = useState(false);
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
      setActiveErrand(ord);
    });
  }, [user?.id]);

  const currentCat = CATEGORIES.find((c) => c.id === category) || CATEGORIES[0];

  const handleSubmit = async () => {
    const cleanDesc = description.trim();
    if (cleanDesc.length < 5) {
      setError('Cuéntanos brevemente qué necesitas (mínimo 5 letras).');
      return;
    }
    if (!openStore && storeName.trim().length < 2) {
      setError('Indica dónde comprar o recoger, o activa "Cualquier tienda".');
      return;
    }

    setError('');
    setSubmitting(true);
    haptics.impact();

    const deliveryLat = deliveryCoords?.lat ?? currentLocation?.lat ?? regionNow.center.lat;
    const deliveryLng = deliveryCoords?.lng ?? currentLocation?.lng ?? regionNow.center.lng;
    const parsedBudget = Number(budgetBs);

    const res = await errandsApi('create', {
      category,
      description: cleanDesc,
      estimatedBudgetBs: Number.isFinite(parsedBudget) && parsedBudget > 0 ? parsedBudget : null,
      preferredVehicle: vehicle,
      storePlace: {
        name: openStore ? 'Cualquier tienda cercana' : storeName.trim(),
        isOpenLocation: openStore,
      },
      deliveryPlace: {
        lat: deliveryLat,
        lng: deliveryLng,
        name: deliveryAddress.trim() || 'Mi ubicación actual',
      },
    });

    setSubmitting(false);
    if (!res.ok) {
      haptics.error();
      setError(res.error || 'No se pudo enviar el mandado.');
      return;
    }

    haptics.success();
    if (res.order) setActiveErrand(res.order);
    setDescription('');
    setStoreName('');
    setBudgetBs('');
  };

  const handleCancel = async () => {
    if (!activeErrand || cancelling) return;
    setCancelling(true);
    haptics.impact();
    const res = await errandsApi('cancel', { errandId: activeErrand.id, reason: 'Cancelado por el pasajero' });
    setCancelling(false);
    if (res.ok) {
      setActiveErrand(null);
    } else {
      setError(res.error || 'No se pudo cancelar el mandado.');
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-background text-white">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-20 pb-28 no-scrollbar">
        <div className="mx-auto w-full max-w-[420px] space-y-4">
          {/* Header compacto */}
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full border border-gold-primary/35 bg-gold-primary/10 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-gold-primary">
                <ShoppingBag className="h-3 w-3" /> Mandados en vivo
              </span>
              <h2 className="mt-1 text-xl font-black tracking-tight text-white">
                Pide un mandado o compra
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                haptics.selection();
                setActiveTransportMode('URBAN_MOTOTAXI');
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/12 bg-white/[0.06] px-3 py-1.5 text-[11px] font-bold text-white/80 active:scale-95"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Taxi
            </button>
          </div>

          {activeErrand ? (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-4 rounded-3xl border border-gold-primary/40 bg-[#131411] p-5 shadow-2xl"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gold-primary/15 text-gold-primary">
                  {activeErrand.status === 'SEARCHING_DRIVER' ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-5 w-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-gold-primary">
                    Mandado en curso
                  </p>
                  <h3 className="text-base font-black text-white">
                    {ERRAND_LABELS[activeErrand.status] || activeErrand.status}
                  </h3>
                </div>
              </div>

              <div className="space-y-2 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-xs">
                <p className="font-bold text-white">{activeErrand.description}</p>
                <p className="text-white/65">
                  <strong className="text-white/85">Lugar:</strong> {activeErrand.storePlace?.name}
                </p>
                <p className="text-white/65">
                  <strong className="text-white/85">Entrega:</strong> {activeErrand.deliveryPlace?.name}
                </p>
                <p className="font-extrabold text-gold-primary">
                  Tarifa base: Bs {activeErrand.baseFeeBs}
                </p>
              </div>

              {['SEARCHING_DRIVER', 'AWAITING_BASE_QR'].includes(activeErrand.status) && (
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => void handleCancel()}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-500/35 bg-rose-500/15 py-3 text-xs font-extrabold text-rose-300 active:scale-[0.98] disabled:opacity-50"
                >
                  <XCircle className="h-4 w-4" />
                  <span>{cancelling ? 'Cancelando…' : 'Cancelar mandado'}</span>
                </button>
              )}
            </motion.div>
          ) : (
            <div className="space-y-3.5 rounded-3xl border border-white/12 bg-[#131411] p-4 shadow-2xl">
              {/* Selector de vehículo (antes que nada) */}
              <DeliveryVehiclePicker
                value={vehicle}
                onChange={setVehicle}
                motoPriceLabel="Base Bs 12"
                bikePriceLabel="Base Bs 8"
                context="errand"
              />

              {/* Categoría */}
              <div className="grid grid-cols-3 gap-1.5">
                {CATEGORIES.map((c) => {
                  const Icon = c.icon;
                  const active = category === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        haptics.selection();
                        setCategory(c.id);
                      }}
                      className={`flex flex-col items-center gap-1 rounded-2xl border px-2 py-2.5 text-center text-[11px] font-extrabold transition active:scale-95 ${
                        active
                          ? 'border-gold-primary bg-gold-primary/15 text-gold-primary'
                          : 'border-white/10 bg-white/[0.03] text-white/70'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span className="leading-tight">{c.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Qué necesitas */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-white/75">¿Qué necesitas?</label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={currentCat.placeholder}
                  className="w-full resize-none rounded-2xl border border-white/12 bg-[#181915] px-3.5 py-2.5 text-[14px] text-white placeholder:text-white/35 focus:border-gold-primary/60 focus:outline-none"
                />
              </div>

              {/* Dónde comprar / recoger */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-bold text-white/75">¿Dónde comprar o recoger?</label>
                  <button
                    type="button"
                    onClick={() => {
                      haptics.selection();
                      setOpenStore((v) => !v);
                    }}
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition ${
                      openStore
                        ? 'border-gold-primary bg-gold-primary/20 text-gold-primary'
                        : 'border-white/12 text-white/60'
                    }`}
                  >
                    {openStore ? '✓ Cualquier tienda' : 'Cualquier tienda'}
                  </button>
                </div>
                {!openStore && (
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="Ej: Mercado Central, Farmacia Chávez..."
                    className="h-11 w-full rounded-2xl border border-white/12 bg-[#181915] px-3.5 text-[14px] text-white placeholder:text-white/35 focus:border-gold-primary/60 focus:outline-none"
                  />
                )}
              </div>

              {/* Dónde entregar + lugares guardados */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-white/75">¿Dónde te lo entregamos?</label>
                {savedPlaces.length > 0 && (
                  <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                    <button
                      type="button"
                      onClick={() => {
                        haptics.selection();
                        setDeliveryAddress('Mi ubicación actual');
                        setDeliveryCoords(null);
                      }}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                        !deliveryCoords
                          ? 'border-gold-primary bg-gold-primary/15 text-gold-primary'
                          : 'border-white/12 text-white/70'
                      }`}
                    >
                      <Navigation className="h-3 w-3" /> GPS actual
                    </button>
                    {savedPlaces.map((sp) => {
                      const Icon = sp.kind === 'home' ? Home : sp.kind === 'work' ? Briefcase : MapPin;
                      return (
                        <button
                          key={sp.id}
                          type="button"
                          onClick={() => {
                            haptics.selection();
                            setDeliveryAddress(`${sp.label} · ${sp.address}`);
                            setDeliveryCoords(
                              typeof sp.lat === 'number' && typeof sp.lng === 'number'
                                ? { lat: sp.lat, lng: sp.lng }
                                : null
                            );
                          }}
                          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/12 bg-white/[0.05] px-2.5 py-1 text-[11px] font-bold text-white/85"
                        >
                          <Icon className="h-3 w-3 text-gold-primary" /> {sp.label}
                        </button>
                      );
                    })}
                  </div>
                )}
                <input
                  type="text"
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder="Tu dirección o referencia de entrega"
                  className="h-11 w-full rounded-2xl border border-white/12 bg-[#181915] px-3.5 text-[14px] text-white placeholder:text-white/35 focus:border-gold-primary/60 focus:outline-none"
                />
              </div>

              {/* Presupuesto opcional */}
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-white">Presupuesto aprox. (opcional)</p>
                  <p className="text-[10px] text-white/50">Solo si el conductor debe comprar algo</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span className="text-xs font-extrabold text-gold-primary">Bs</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    value={budgetBs}
                    onChange={(e) => setBudgetBs(e.target.value)}
                    placeholder="0"
                    className="h-9 w-20 rounded-xl border border-white/15 bg-[#181915] px-2.5 text-right text-sm font-bold text-white focus:border-gold-primary focus:outline-none"
                  />
                </div>
              </div>

              {/* Tarifa clara */}
              <div className="flex items-center justify-between rounded-2xl border border-gold-primary/25 bg-gold-primary/[0.08] px-3.5 py-2.5 text-xs">
                <span className="text-white/80">
                  Base del mandado ({vehicle === 'BICI' ? 'Bicicleta' : 'Mototaxi'})
                </span>
                <span className="font-black text-gold-primary">
                  Bs {vehicle === 'BICI' ? 8 : 12}
                </span>
              </div>

              {error && (
                <p className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300">
                  {error}
                </p>
              )}

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmit()}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gold-primary px-4 py-3 text-xs font-black uppercase tracking-wider text-[#070807] shadow-lg shadow-gold-primary/25 transition active:scale-[0.98] disabled:opacity-50"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShoppingBag className="h-4 w-4" />}
                <span>{submitting ? 'Enviando mandado…' : 'Solicitar mandado'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
