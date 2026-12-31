'use client';

import { useState, useEffect, useRef } from 'react';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { compressToLimit } from '@/lib/imageUtils';
import { useAppStore } from '@/store/useAppStore';
import { IosModal } from '@/components/shared/IosModal';
import {
  Bell,
  Bike,
  Briefcase,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  CreditCard,
  DollarSign,
  HelpCircle,
  Home,
  Image as ImageIcon,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  MessageCircle,
  Navigation,
  PencilLine,
  Plus,
  QrCode,
  Settings,
  Shield,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { haptics } from '@/utils/haptics';
import { audio } from '@/utils/audio';
import { notifications } from '@/utils/notifications';
import { checkPushPermissionAsync, enablePush, getPromoPref, setPromoPref } from '@/services/pushClient';
import { usePwa } from '@/utils/pwa';
import { APP_VERSION } from '@/lib/appVersion';
import { DriverVehicleModal } from '@/components/modals/DriverVehicleModal';
import { VehicleIcon } from '@/components/ui/VehicleIcon';
import { apiService } from '@/services/apiService';
import { useRegion } from '@/hooks/useRegion';

interface SavedPlace {
  id: string;
  label: string;
  address: string;
  kind: 'home' | 'work' | 'other';
  lat?: number;
  lng?: number;
}

const PLACES_KEY = 'llamago_saved_places_v1';
const SUPPORT_WA = '59173996252';

const FAQS = [
  {
    q: '¿Cómo se calculan las tarifas?',
    a: 'En Riberalta la tarifa se calcula por distancia real de calle: Mototaxi desde Bs 5 y Auto desde Bs 10. Siempre ves el precio antes de pedir.',
  },
  {
    q: '¿Cómo funciona el pago en Delivery?',
    a: 'Todos los pedidos de comida y tiendas son 100 % prepago por QR. El repartidor entrega directo en tu puerta sin cobrarte nada adicional.',
  },
  {
    q: '¿Qué pasa si olvidé un objeto en un viaje?',
    a: 'Escríbenos a nuestro WhatsApp oficial indicando la hora aproximada del viaje y te ayudamos a contactar al conductor.',
  },
];

function IosToggle({ checked, onToggle, label }: { checked: boolean; onToggle: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => {
        haptics.selection();
        onToggle();
      }}
      className={`relative h-[30px] w-[50px] shrink-0 rounded-full transition-colors ${
        checked ? 'bg-[#F5C542]' : 'bg-[#2A2B26] border border-white/10'
      }`}
    >
      <span
        className={`absolute left-0 top-[3px] h-6 w-6 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-[23px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
}

export const ProfileView = () => {
  const {
    user,
    role,
    setCurrentView,
    setActiveTab,
    setDestination,
    setPassengerState,
    updateUserProfile,
    logout,
    preferences,
    setPaymentMethod,
    toggleNotification,
    toggleSetting,
    setShowPwaModal,
  } = useAppStore();
  const regionNow = useRegion();
  const autoClass = useAppStore((st) => st.autoClass);
  const setAutoClass = useAppStore((st) => st.setAutoClass);
  const [notifPermission, setNotifPermission] = useState<string>(() => notifications.getPermission());
  const [promosOn, setPromosOn] = useState<boolean>(() => (typeof window === 'undefined' ? true : getPromoPref()));
  const [showVehicleModal, setShowVehicleModal] = useState(false);
  const { isStandalone } = usePwa();

  useEffect(() => {
    let alive = true;
    void checkPushPermissionAsync().then((p) => {
      if (alive) setNotifPermission(p);
    });
    return () => {
      alive = false;
    };
  }, []);

  const isPassenger = role === 'PASSENGER';

  // Modales funcionales
  const [activeModal, setActiveModal] = useState<
    'EDIT_PROFILE' | 'PLACES' | 'PAYMENTS' | 'NOTIFICATIONS' | 'SECURITY' | 'SETTINGS' | 'SUPPORT' | 'DRIVER_REGISTRATION' | null
  >(null);

  // Personalización real del perfil (Firestore users/{uid})
  const [editName, setEditName] = useState(user?.name || '');
  const [editPhone, setEditPhone] = useState(user?.phone || '');
  const [editAvatar, setEditAvatar] = useState<string>(user?.avatar || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const avatarInputRef = useRef<HTMLInputElement>(null);

  // Lugares guardados reales (localStorage + Firestore users/{uid}.savedPlaces)
  const [places, setPlaces] = useState<SavedPlace[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(PLACES_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [newPlaceLabel, setNewPlaceLabel] = useState('');
  const [newPlaceAddress, setNewPlaceAddress] = useState('');
  const [newPlaceKind, setNewPlaceKind] = useState<'home' | 'work' | 'other'>('home');
  const [newPlaceCoords, setNewPlaceCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locatingPlace, setLocatingPlace] = useState(false);
  const [placeGpsMsg, setPlaceGpsMsg] = useState('');

  const [faqOpen, setFaqOpen] = useState<number | null>(0);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // Cargar lugares guardados desde Firestore si existen
  useEffect(() => {
    if (!user?.id) return;
    let alive = true;
    void getDoc(doc(db, 'users', user.id))
      .then((snap) => {
        if (!alive || !snap.exists()) return;
        const data = snap.data();
        if (Array.isArray(data?.savedPlaces) && data.savedPlaces.length > 0) {
          setPlaces(data.savedPlaces);
          try {
            localStorage.setItem(PLACES_KEY, JSON.stringify(data.savedPlaces));
          } catch {}
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [user?.id]);

  // Sync Dark/Light theme
  useEffect(() => {
    if (!preferences.settings.darkMode) {
      document.body.classList.add('theme-light');
      document.documentElement.classList.add('theme-light');
    } else {
      document.body.classList.remove('theme-light');
      document.documentElement.classList.remove('theme-light');
    }
  }, [preferences.settings.darkMode]);

  const handleLogout = async () => {
    haptics.impact();
    await apiService.logout();
    logout();
    setCurrentView('LOGIN');
  };

  const openEditProfile = () => {
    haptics.selection();
    setEditName(user?.name || '');
    setEditPhone(user?.phone || '');
    setEditAvatar(user?.avatar || '');
    setProfileMsg('');
    setActiveModal('EDIT_PROFILE');
  };

  const handlePickAvatar = async (file?: File) => {
    if (!file) return;
    try {
      const compressed = await compressToLimit(file, 480, 95_000);
      setEditAvatar(compressed);
      haptics.selection();
    } catch {
      setProfileMsg('No se pudo procesar esa foto. Prueba otra imagen.');
    }
  };

  const handleSaveProfile = async () => {
    const cleanName = editName.trim();
    if (cleanName.length < 2) {
      setProfileMsg('Escribe un nombre válido.');
      return;
    }
    setSavingProfile(true);
    setProfileMsg('');
    try {
      const cleanPhone = editPhone.trim() || user?.phone || '';
      if (user?.id) {
        await updateDoc(doc(db, 'users', user.id), {
          name: cleanName,
          phone: cleanPhone,
          avatar: editAvatar || '',
        });
      }
      updateUserProfile({ name: cleanName, phone: cleanPhone, avatar: editAvatar || '' });
      haptics.success();
      setActiveModal(null);
    } catch {
      haptics.error();
      setProfileMsg('No se pudo guardar en el servidor. Intenta nuevamente.');
    } finally {
      setSavingProfile(false);
    }
  };

  const persistPlaces = async (next: SavedPlace[]) => {
    setPlaces(next);
    try {
      localStorage.setItem(PLACES_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event('llamago:saved-places-updated'));
    } catch {}
    if (user?.id && !user.id.startsWith('dev-tester-')) {
      await updateDoc(doc(db, 'users', user.id), { savedPlaces: next }).catch(() => {});
    }
  };

  const handleCaptureGpsForPlace = async () => {
    if (locatingPlace) return;
    setLocatingPlace(true);
    setPlaceGpsMsg('');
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
          reject(new Error('GPS no disponible'));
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
      setNewPlaceCoords(coords);

      let readable = `Ubicación GPS (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`;
      try {
        const r = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=json&lat=${coords.lat}&lon=${coords.lng}&zoom=18&addressdetails=1`,
          { headers: { 'Accept-Language': 'es' } }
        );
        if (r.ok) {
          const d = await r.json();
          const road = d?.address?.road || d?.address?.pedestrian || d?.address?.neighbourhood || d?.address?.suburb;
          const house = d?.address?.house_number;
          if (road) readable = house ? `${road} #${house}` : road;
          else if (typeof d?.display_name === 'string') readable = d.display_name.split(',').slice(0, 2).join(', ');
        }
      } catch { /* fallback a coordenadas */ }

      setNewPlaceAddress(readable);
      if (!newPlaceLabel.trim()) {
        setNewPlaceLabel(newPlaceKind === 'home' ? 'Casa' : newPlaceKind === 'work' ? 'Trabajo' : 'Mi ubicación');
      }
      setPlaceGpsMsg('Ubicación GPS exacta capturada ✓');
      haptics.success();
    } catch {
      haptics.error();
      setPlaceGpsMsg('No se pudo obtener tu GPS. Activa la ubicación o escribe la dirección.');
    } finally {
      setLocatingPlace(false);
    }
  };

  const handleAddPlace = async () => {
    const label = newPlaceLabel.trim();
    const address = newPlaceAddress.trim();
    if (!label || !address) return;
    haptics.success();
    const next: SavedPlace[] = [
      ...places,
      {
        id: `pl-${Date.now()}`,
        label,
        address,
        kind: newPlaceKind,
        ...(newPlaceCoords ? { lat: newPlaceCoords.lat, lng: newPlaceCoords.lng } : {}),
      },
    ];
    setNewPlaceLabel('');
    setNewPlaceAddress('');
    setNewPlaceCoords(null);
    setPlaceGpsMsg('');
    await persistPlaces(next);
  };

  const handleGoToSavedPlace = (p: SavedPlace) => {
    haptics.impact();
    const hasCoords = typeof p.lat === 'number' && typeof p.lng === 'number';
    setDestination({
      lat: hasCoords ? (p.lat as number) : regionNow.center.lat,
      lng: hasCoords ? (p.lng as number) : regionNow.center.lng,
      name: p.label,
      address: p.address,
      isCustom: !hasCoords,
    });
    setPassengerState('CONFIRMING');
    setActiveModal(null);
    setActiveTab('HOME');
  };

  const initials =
    (user?.name || 'LG')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || 'LG';

  return (
    <div className="w-full h-full bg-[#070807] px-4 py-5 text-white overflow-x-hidden overflow-y-auto no-scrollbar">
      <div className="pt-safe max-w-[430px] mx-auto space-y-4 pb-12">
        {/* Header 2027 */}
        <div className="flex items-center justify-between">
          <h2 className="font-display text-[26px] font-black tracking-[-0.03em] text-white">
            Mi cuenta
          </h2>
          <span className="inline-flex items-center gap-1 rounded-full border border-[#F5C542]/45 bg-[#F5C542]/12 px-2.5 py-1 text-[11px] font-extrabold text-[#FFEB12]">
            <Sparkles className="h-3 w-3" /> 2027
          </span>
        </div>

        {/* Tarjeta de perfil tocable para editar foto y datos reales */}
        <button
          type="button"
          onClick={openEditProfile}
          className="w-full rounded-[24px] border border-white/12 bg-[#131411] p-4 flex items-center gap-3.5 text-left active:scale-[0.985] transition"
        >
          {user?.avatar ? (
            <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full border border-[#F5C542]/55 bg-[#141511]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={user.avatar} alt={user.name} className="h-full w-full object-cover" />
            </div>
          ) : (
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-[#F5C542]/45 bg-gradient-to-br from-[#2B2410] to-[#141511] text-lg font-black text-[#FFEB12]">
              {initials}
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="text-[15.5px] leading-tight font-extrabold text-white break-words">
                {user?.name || 'Usuario LlamaGO'}
              </h3>
              <span className="shrink-0 rounded-full bg-[#FFEB12]/16 px-2 py-0.5 text-[9.5px] font-black uppercase text-[#FFEB12]">
                {isPassenger ? 'Pasajero' : 'Conductor'}
              </span>
            </div>
            <p className="text-[12px] text-[#A8A8A0] mt-0.5 truncate">
              {user?.phone || regionNow.name}
            </p>
            <div className="flex items-center gap-2 mt-1 text-[11.5px]">
              <span className="inline-flex items-center gap-1 font-bold text-[#FFEB12]">
                <Star className="w-3.5 h-3.5 fill-[#FFEB12]" />
                {user?.rating ? Number(user.rating).toFixed(1) : 'Nuevo'}
              </span>
              <span className="text-[#8E8E86]">· {user?.trips || 0} viajes</span>
            </div>
          </div>

          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/12 bg-white/[0.06] text-[#FFEB12]">
            <PencilLine className="h-4 w-4" />
          </span>
        </button>

        {/* Gestión de vehículo (solo conductores) */}
        {!isPassenger && (
          <div className="rounded-[22px] border border-[#F5C542]/35 bg-[#131411] p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-[#0C0C0C] border border-[#F5C542]/35 flex items-center justify-center text-[#FFEB12] shrink-0">
                <VehicleIcon type={user?.vehicleType || 'MOTOTAXI'} className="w-6 h-6 stroke-[2.2]" />
              </div>
              <div className="min-w-0">
                <p className="text-[13.5px] font-extrabold text-white truncate">
                  {user?.vehicleType === 'BICI'
                    ? 'Bicicleta · Delivery y Mandados'
                    : user?.vehicleType === 'MOTOCAR'
                    ? 'Motocar de Carga'
                    : user?.vehicleType === 'TAXI_AUTO'
                    ? 'Taxi en Automóvil'
                    : 'Mototaxi'}
                </p>
                <p className="text-[11px] text-[#A8A8A0] truncate">
                  {user?.motorcycle || 'Estándar'} · {user?.plate || 'Sin placa'}
                </p>
              </div>
            </div>
            <button
              onClick={() => {
                haptics.impact();
                setShowVehicleModal(true);
              }}
              className="shrink-0 rounded-full bg-[#FFEB12] px-3.5 py-2 text-[11.5px] font-black text-[#090A08] active:scale-95 transition"
            >
              Cambiar
            </button>
          </div>
        )}

        {/* Banner postulación conductor (solo pasajeros) */}
        {isPassenger && (
          <div className="rounded-[22px] border border-[#F5C542]/28 bg-[#131411] p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFEB12]/14 text-[#FFEB12]">
                <Bike className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[13px] font-extrabold text-white">¿Quieres ser Conductor?</p>
                <p className="text-[11px] text-[#A8A8A0]">Genera ingresos en {regionNow.name}</p>
              </div>
            </div>
            <button
              onClick={() => {
                haptics.impact();
                setActiveModal('DRIVER_REGISTRATION');
              }}
              className="shrink-0 rounded-full bg-[#FFEB12] px-3.5 py-2 text-[11.5px] font-black text-[#090A08] active:scale-95 transition"
            >
              Requisitos
            </button>
          </div>
        )}

        {/* Push notifications banner o toggle promos */}
        {notifPermission !== 'granted' ? (
          <div className="rounded-[22px] border border-[#F5C542]/35 bg-[#FFEB12]/10 p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFEB12]/20 text-[#FFEB12]">
                <Bell className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[13px] font-extrabold text-white">Activar avisos en vivo</p>
                <p className="text-[11px] text-[#E6DFC5]">Alertas al instante de viajes y pedidos</p>
              </div>
            </div>
            <button
              onClick={async () => {
                haptics.impact();
                const granted = await enablePush();
                if (granted) {
                  setNotifPermission('granted');
                  audio.messageReceived();
                  haptics.success();
                }
              }}
              className="shrink-0 rounded-full bg-[#FFEB12] px-3.5 py-2 text-[11.5px] font-black text-[#090A08] active:scale-95 transition"
            >
              Activar
            </button>
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-[#131411] px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Bell className="h-5 w-5 shrink-0 text-[#FFEB12]" />
              <div className="min-w-0">
                <p className="text-[13px] font-bold text-white">Ofertas de restaurantes</p>
                <p className="text-[11px] text-[#A8A8A0]">Máximo 3 avisos por semana</p>
              </div>
            </div>
            <IosToggle
              checked={promosOn}
              onToggle={() => {
                const v = !promosOn;
                setPromosOn(v);
                void setPromoPref(v);
              }}
              label="Ofertas de restaurantes"
            />
          </div>
        )}

        {/* Categoría del auto (Santa Cruz conductores) */}
        {role === 'DRIVER' && user?.vehicleType === 'TAXI_AUTO' && regionNow.id === 'SANTA_CRUZ' && (
          <div className="rounded-[20px] border border-white/10 bg-[#131411] p-4">
            <p className="text-xs font-extrabold text-white">Categoría de mi auto</p>
            <p className="mt-0.5 text-[11px] leading-snug text-[#A8A8A0]">
              Confort: auto nuevo con aire acondicionado. Premium: el mejor auto. Se aplica al conectarte.
            </p>
            <div role="radiogroup" aria-label="Categoría de mi auto" className="mt-2.5 grid grid-cols-3 gap-2">
              {([['STANDARD', 'Normal'], ['COMFORT', 'Confort'], ['PREMIUM', 'Premium']] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={autoClass === id}
                  onClick={() => {
                    haptics.selection();
                    setAutoClass(id);
                  }}
                  className={`min-h-11 rounded-xl border text-xs font-bold transition active:scale-95 ${
                    autoClass === id
                      ? 'border-[#FFEB12] bg-[#FFEB12]/16 text-[#FFEB12]'
                      : 'border-white/10 text-[#A8A8A0]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Menú agrupado estilo iOS — cada fila abre su modal real */}
        <div className="divide-y divide-white/10 overflow-hidden rounded-[22px] border border-white/10 bg-[#131411]">
          {isPassenger && (
            <button
              type="button"
              onClick={() => {
                haptics.selection();
                setActiveModal('PLACES');
              }}
              className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-white/5"
            >
              <MapPin className="h-5 w-5 shrink-0 text-[#FFEB12]" />
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-bold text-white">Mis lugares</p>
                <p className="text-[11px] text-[#A8A8A0]">
                  {places.length > 0 ? `${places.length} guardados · Toca para ir` : 'Casa · Trabajo · Favoritos'}
                </p>
              </div>
              <ChevronRight className="h-4 w-4 text-white/35" />
            </button>
          )}

          {isPassenger && (
            <button
              type="button"
              onClick={() => {
                haptics.selection();
                setActiveModal('PAYMENTS');
              }}
              className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-white/5"
            >
              <CreditCard className="h-5 w-5 shrink-0 text-[#FFEB12]" />
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-bold text-white">Pagos</p>
                <p className="text-[11px] text-[#A8A8A0]">Efectivo en viajes · QR en Delivery</p>
              </div>
              <ChevronRight className="h-4 w-4 text-white/35" />
            </button>
          )}

          {!isPassenger && (
            <button
              type="button"
              onClick={() => {
                haptics.selection();
                setShowVehicleModal(true);
              }}
              className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-white/5"
            >
              <Bike className="h-5 w-5 shrink-0 text-[#FFEB12]" />
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-bold text-white">Mis vehículos</p>
                <p className="text-[11px] text-[#A8A8A0]">Gestionar o cambiar de vehículo</p>
              </div>
              <ChevronRight className="h-4 w-4 text-white/35" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              haptics.selection();
              setActiveModal('NOTIFICATIONS');
            }}
            className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-white/5"
          >
            <Bell className="h-5 w-5 shrink-0 text-[#FFEB12]" />
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-bold text-white">Notificaciones</p>
              <p className="text-[11px] text-[#A8A8A0]">Sonidos, avisos de llegada y alertas</p>
            </div>
            <ChevronRight className="h-4 w-4 text-white/35" />
          </button>

          <button
            type="button"
            onClick={() => {
              haptics.selection();
              setActiveModal('SECURITY');
            }}
            className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-white/5"
          >
            <Shield className="h-5 w-5 shrink-0 text-[#FFEB12]" />
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-bold text-white">Seguridad y Privacidad</p>
              <p className="text-[11px] text-[#A8A8A0]">GPS en vivo, privacidad y cuenta</p>
            </div>
            <ChevronRight className="h-4 w-4 text-white/35" />
          </button>

          <button
            type="button"
            onClick={() => {
              haptics.selection();
              setActiveModal('SETTINGS');
            }}
            className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-white/5"
          >
            <Settings className="h-5 w-5 shrink-0 text-[#FFEB12]" />
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-bold text-white">Configuración</p>
              <p className="text-[11px] text-[#A8A8A0]">Tema, unidades y vibración táctil</p>
            </div>
            <ChevronRight className="h-4 w-4 text-white/35" />
          </button>

          <button
            type="button"
            onClick={() => {
              haptics.selection();
              setActiveModal('SUPPORT');
            }}
            className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-white/5"
          >
            <HelpCircle className="h-5 w-5 shrink-0 text-[#FFEB12]" />
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-bold text-white">Ayuda y Soporte 24/7</p>
              <p className="text-[11px] text-[#A8A8A0]">WhatsApp +591 73996252</p>
            </div>
            <ChevronRight className="h-4 w-4 text-white/35" />
          </button>
        </div>

        {/* Estado de instalación PWA */}
        {!isStandalone && (
          <button
            type="button"
            onClick={() => {
              haptics.heavy();
              setShowPwaModal(true);
            }}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#F5C542]/35 bg-[#131411] py-3 text-xs font-extrabold text-[#FFEB12] active:scale-[0.98] transition"
          >
            <Smartphone className="h-4 w-4" />
            <span>Instalar LlamaGO en pantalla de inicio</span>
          </button>
        )}

        {/* Cerrar sesión */}
        <button
          type="button"
          onClick={handleLogout}
          className="w-full py-3.5 bg-[#EF4444]/15 border border-[#EF4444]/35 text-[#FCA5A5] hover:bg-[#EF4444]/20 rounded-2xl font-bold text-xs flex items-center justify-center gap-2 transition active:scale-[0.98]"
        >
          <LogOut className="w-4 h-4" />
          <span>Cerrar sesión</span>
        </button>

        <p className="text-center text-[11px] text-[#6B6B65] pb-4">
          LlamaGO App v{APP_VERSION} · Edición 2027 · Bolivia
        </p>
      </div>

      {/* MODAL: EDITAR / PERSONALIZAR PERFIL (Firestore real) */}
      <IosModal
        isOpen={activeModal === 'EDIT_PROFILE'}
        onClose={() => setActiveModal(null)}
        title="Personalizar perfil"
      >
        <div className="space-y-4 text-white">
          <div className="flex flex-col items-center">
            {editAvatar ? (
              <div className="h-20 w-20 overflow-hidden rounded-full border-2 border-[#F5C542] bg-[#141511]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={editAvatar} alt={editName} className="h-full w-full object-cover" />
              </div>
            ) : (
              <div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-[#F5C542]/50 bg-gradient-to-br from-[#2B2410] to-[#141511] text-2xl font-black text-[#FFEB12]">
                {(editName || user?.name || 'LG')
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w[0]?.toUpperCase() ?? '')
                  .join('') || 'LG'}
              </div>
            )}

            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                void handlePickAvatar(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#F5C542]/45 bg-[#FFEB12]/14 px-3.5 py-1.5 text-xs font-extrabold text-[#FFEB12]"
              >
                <Camera className="h-3.5 w-3.5" />
                Subir foto
              </button>
              {editAvatar && (
                <button
                  type="button"
                  onClick={() => setEditAvatar('')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/14 bg-white/[0.06] px-3.5 py-1.5 text-xs font-bold text-white/85"
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  Solo iniciales
                </button>
              )}
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#A8A8A0]">
                Nombre visible
              </label>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="mt-1 h-11 w-full rounded-2xl border border-white/12 bg-[#181915] px-3.5 text-sm text-white focus:border-[#FFEB12]/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#A8A8A0]">
                Teléfono
              </label>
              <input
                type="tel"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                className="mt-1 h-11 w-full rounded-2xl border border-white/12 bg-[#181915] px-3.5 text-sm text-white focus:border-[#FFEB12]/60 focus:outline-none"
              />
            </div>
          </div>

          {profileMsg && <p className="text-xs text-rose-300">{profileMsg}</p>}

          <button
            type="button"
            disabled={savingProfile}
            onClick={() => void handleSaveProfile()}
            className="w-full min-h-12 rounded-2xl bg-[#FFEB12] text-[#090A08] font-black text-sm active:scale-[0.98] transition disabled:opacity-50"
          >
            {savingProfile ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </div>
      </IosModal>

      {/* MODAL: MIS LUGARES GUARDADOS (Real + abre Taxi directo) */}
      <IosModal
        isOpen={activeModal === 'PLACES'}
        onClose={() => setActiveModal(null)}
        title="Mis lugares guardados"
      >
        <div className="space-y-3 text-white">
          {places.length === 0 ? (
            <p className="rounded-2xl border border-white/10 bg-[#181915] p-4 text-center text-xs text-[#A8A8A0]">
              Guarda tu Casa, Trabajo o lugares frecuentes para pedir taxi en 1 toque.
            </p>
          ) : (
            <div className="space-y-2">
              {places.map((p) => {
                const Icon = p.kind === 'home' ? Home : p.kind === 'work' ? Briefcase : MapPin;
                return (
                  <div
                    key={p.id}
                    className="flex items-center gap-2 rounded-2xl border border-white/10 bg-[#181915] p-3"
                  >
                    <button
                      type="button"
                      onClick={() => handleGoToSavedPlace(p)}
                      className="flex flex-1 items-center gap-3 text-left min-w-0"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFEB12]/14 text-[#FFEB12]">
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-xs font-extrabold text-white">{p.label}</p>
                          {typeof p.lat === 'number' && (
                            <span className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-300">
                              GPS
                            </span>
                          )}
                        </div>
                        <p className="truncate text-[11px] text-[#A8A8A0]">{p.address}</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-[#FFEB12]/16 px-2.5 py-1 text-[10px] font-black text-[#FFEB12]">
                        Ir →
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Eliminar ${p.label}`}
                      onClick={() => void persistPlaces(places.filter((x) => x.id !== p.id))}
                      className="p-2 text-[#8E8E86] hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-2 rounded-2xl border border-white/10 bg-[#141511] p-3.5">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#FFEB12]">
              Agregar lugar
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {([['home', 'Casa'], ['work', 'Trabajo'], ['other', 'Otro']] as const).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setNewPlaceKind(k);
                    if (!newPlaceLabel) setNewPlaceLabel(lbl);
                  }}
                  className={`rounded-xl border py-1.5 text-[11px] font-bold ${
                    newPlaceKind === k
                      ? 'border-[#FFEB12] bg-[#FFEB12]/16 text-[#FFEB12]'
                      : 'border-white/10 text-[#A8A8A0]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={locatingPlace}
              onClick={() => void handleCaptureGpsForPlace()}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#FFEB12]/40 bg-[#FFEB12]/12 px-3 py-2.5 text-xs font-extrabold text-[#FFEB12] transition active:scale-[0.98] disabled:opacity-60"
            >
              {locatingPlace ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Navigation className="h-3.5 w-3.5" />}
              <span>{locatingPlace ? 'Obteniendo GPS exacto…' : 'Usar mi ubicación GPS exacta'}</span>
            </button>
            {placeGpsMsg && (
              <p className={`text-[11px] font-semibold ${newPlaceCoords ? 'text-emerald-400' : 'text-amber-300'}`}>
                {placeGpsMsg}
              </p>
            )}
            <input
              type="text"
              value={newPlaceLabel}
              onChange={(e) => setNewPlaceLabel(e.target.value)}
              placeholder="Nombre (ej. Casa, Trabajo)"
              className="h-10 w-full rounded-xl border border-white/12 bg-[#181915] px-3 text-xs text-white placeholder:text-[#8E8E86] focus:border-[#FFEB12]/60 focus:outline-none"
            />
            <input
              type="text"
              value={newPlaceAddress}
              onChange={(e) => {
                setNewPlaceAddress(e.target.value);
                setNewPlaceCoords(null);
              }}
              placeholder="Dirección o referencia (ej. Av. Beni esq. 6)"
              className="h-10 w-full rounded-xl border border-white/12 bg-[#181915] px-3 text-xs text-white placeholder:text-[#8E8E86] focus:border-[#FFEB12]/60 focus:outline-none"
            />
            <button
              type="button"
              disabled={!newPlaceLabel.trim() || !newPlaceAddress.trim()}
              onClick={() => void handleAddPlace()}
              className="w-full min-h-10 rounded-xl bg-[#FFEB12] text-[#090A08] font-black text-xs flex items-center justify-center gap-1.5 disabled:opacity-40"
            >
              <Plus className="h-4 w-4" />
              Guardar lugar
            </button>
          </div>
        </div>
      </IosModal>

      {/* MODAL: MÉTODOS DE PAGO (solo informativo, sin selección) */}
      <IosModal isOpen={activeModal === 'PAYMENTS'} onClose={() => setActiveModal(null)} title="Cómo se paga en LlamaGO">
        <div className="space-y-3 text-white">
          <p className="text-xs leading-relaxed text-[#A8A8A0]">
            En LlamaGO no necesitas registrar tarjetas de crédito ni débito. Según el servicio que uses, pagas así:
          </p>

          <div className="rounded-2xl border border-white/10 bg-[#181915] p-4 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFEB12]/14 text-[#FFEB12]">
                  <DollarSign className="w-4 h-4" />
                </span>
                <p className="text-xs font-extrabold text-white">Efectivo en Bolivianos (Bs)</p>
              </div>
              <span className="shrink-0 rounded-full bg-white/[0.07] px-2 py-0.5 text-[10px] font-bold text-white/75">
                Viajes
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-[#A8A8A0] pl-11">
              Pagas directo al conductor al llegar a tu destino, sin recargos ocultos.
            </p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#181915] p-4 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFEB12]/14 text-[#FFEB12]">
                  <QrCode className="w-4 h-4" />
                </span>
                <p className="text-xs font-extrabold text-white">Pago por QR Bolivia</p>
              </div>
              <span className="shrink-0 rounded-full bg-white/[0.07] px-2 py-0.5 text-[10px] font-bold text-white/75">
                Delivery y Mandados
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-[#A8A8A0] pl-11">
              Los pedidos de comida y tiendas son 100 % prepago por QR (Yasta y cualquier banco). El repartidor solo entrega en tu puerta.
            </p>
          </div>
        </div>
      </IosModal>

      {/* MODAL: NOTIFICACIONES */}
      <IosModal isOpen={activeModal === 'NOTIFICATIONS'} onClose={() => setActiveModal(null)} title="Notificaciones">
        <div className="space-y-3 text-xs">
          {[
            { key: 'rideUpdates' as const, title: 'Estado de viaje y llegada', sub: 'Avisos cuando el conductor acepta o llega' },
            { key: 'promotions' as const, title: 'Promociones y novedades', sub: 'Descuentos de restaurantes y viajes' },
            { key: 'securityAlerts' as const, title: 'Alertas de seguridad', sub: 'Avisos importantes de tu cuenta' },
            { key: 'sounds' as const, title: 'Sonidos de la app', sub: 'Alertas sonoras al recibir mensajes' },
          ].map((item) => (
            <div key={item.key} className="flex items-center justify-between p-3.5 rounded-2xl bg-[#181915] border border-white/10">
              <div>
                <p className="font-bold text-white">{item.title}</p>
                <p className="text-[11px] text-[#A8A8A0]">{item.sub}</p>
              </div>
              <IosToggle
                checked={preferences.notifications[item.key]}
                onToggle={() => toggleNotification(item.key)}
                label={item.title}
              />
            </div>
          ))}
        </div>
      </IosModal>

      {/* MODAL: SEGURIDAD Y PRIVACIDAD */}
      <IosModal isOpen={activeModal === 'SECURITY'} onClose={() => setActiveModal(null)} title="Seguridad y Privacidad">
        <div className="space-y-3 text-xs">
          <div className="p-4 rounded-2xl bg-[#181915] border border-white/10 space-y-1.5">
            <div className="flex items-center gap-2 text-[#FFEB12] font-extrabold">
              <ShieldCheck className="w-4 h-4" />
              <span>Privacidad de ubicación</span>
            </div>
            <p className="text-[11.5px] text-[#A8A8A0]">
              Tu ubicación GPS solo se comparte mientras tienes un viaje o turno activo.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#181915] border border-white/10 space-y-1.5">
            <div className="flex items-center gap-2 text-[#FFEB12] font-extrabold">
              <Lock className="w-4 h-4" />
              <span>Conductores verificados</span>
            </div>
            <p className="text-[11.5px] text-[#A8A8A0]">
              Todos los conductores pasan por verificación humana de identidad y vehículo antes de poder trabajar.
            </p>
          </div>

          {!showDeleteConfirm ? (
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(true)}
              className="w-full py-3 bg-[#EF4444]/12 border border-[#EF4444]/35 text-[#FCA5A5] font-bold rounded-xl text-xs"
            >
              Eliminar mi cuenta LlamaGO
            </button>
          ) : (
            <div className="p-4 rounded-2xl bg-[#EF4444]/12 border border-[#EF4444]/40 space-y-3">
              <p className="text-xs text-[#FCA5A5] font-extrabold">¿Seguro que deseas salir y solicitar eliminación?</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => setShowDeleteConfirm(false)} className="flex-1 py-2.5 rounded-xl bg-[#181915] text-white font-semibold">
                  Cancelar
                </button>
                <a
                  href="/eliminar-cuenta"
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 text-center text-white font-bold"
                >
                  Continuar
                </a>
              </div>
            </div>
          )}
        </div>
      </IosModal>

      {/* MODAL: CONFIGURACIÓN */}
      <IosModal isOpen={activeModal === 'SETTINGS'} onClose={() => setActiveModal(null)} title="Configuración">
        <div className="space-y-3 text-xs">
          <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#181915] border border-white/10">
            <div>
              <p className="font-bold text-white">Unidades de distancia</p>
              <p className="text-[11px] text-[#A8A8A0]">
                {preferences.settings.units === 'km' ? 'Kilómetros (km)' : 'Millas (mi)'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                haptics.selection();
                toggleSetting('units');
              }}
              className="px-3 py-1.5 rounded-xl bg-[#FFEB12] text-[#090A08] font-black text-xs"
            >
              {preferences.settings.units === 'km' ? 'Km' : 'Mi'}
            </button>
          </div>

          <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#181915] border border-white/10">
            <div>
              <p className="font-bold text-white">Vibración táctil (Haptics)</p>
              <p className="text-[11px] text-[#A8A8A0]">Respuesta suave al tocar botones</p>
            </div>
            <IosToggle
              checked={preferences.settings.hapticFeedback}
              onToggle={() => toggleSetting('hapticFeedback')}
              label="Vibración táctil"
            />
          </div>
        </div>
      </IosModal>

      {/* MODAL: AYUDA Y SOPORTE 24/7 (WhatsApp oficial +591 73996252 + FAQs) */}
      <IosModal isOpen={activeModal === 'SUPPORT'} onClose={() => setActiveModal(null)} title="Ayuda y Soporte 24/7">
        <div className="space-y-3 text-xs">
          <div className="divide-y divide-white/10 overflow-hidden rounded-2xl border border-white/10 bg-[#181915]">
            {FAQS.map((item, i) => (
              <button
                key={item.q}
                type="button"
                onClick={() => setFaqOpen(faqOpen === i ? null : i)}
                className="w-full px-3.5 py-3 text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white">{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[#A8A8A0] transition-transform ${
                      faqOpen === i ? 'rotate-180 text-[#FFEB12]' : ''
                    }`}
                  />
                </div>
                {faqOpen === i && (
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#B8B8AE]">{item.a}</p>
                )}
              </button>
            ))}
          </div>

          <a
            href={`https://wa.me/${SUPPORT_WA}?text=Hola%20LlamaGO,%20necesito%20ayuda%20con%20la%20app`}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-3.5 bg-[#FFEB12] text-[#090A08] rounded-2xl font-black flex items-center justify-center gap-2 shadow-lg active:scale-[0.98] transition"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Escribir por WhatsApp (+591 73996252)</span>
          </a>
        </div>
      </IosModal>

      {/* MODAL: POSTULACIÓN CONDUCTOR */}
      <IosModal
        isOpen={activeModal === 'DRIVER_REGISTRATION'}
        onClose={() => setActiveModal(null)}
        title="Trabaja como Conductor"
      >
        <div className="space-y-3.5 text-xs">
          <div className="p-4 rounded-2xl bg-[#FFEB12]/10 border border-[#F5C542]/40 space-y-1.5">
            <p className="font-extrabold text-[#FFEB12]">Requisitos en {regionNow.name}</p>
            <p className="text-[11.5px] text-[#D8D8CE]">
              Tu cuenta actual es de Pasajero. Para trabajar como conductor necesitas crear una cuenta de conductor y pasar la verificación.
            </p>
          </div>
          <div className="p-3.5 rounded-2xl bg-[#181915] border border-white/10 space-y-2 text-[11.5px]">
            <p className="flex items-center gap-2"><Check className="w-4 h-4 text-[#FFEB12] shrink-0" /> Cédula de Identidad vigente</p>
            <p className="flex items-center gap-2"><Check className="w-4 h-4 text-[#FFEB12] shrink-0" /> Licencia de conducir vigente</p>
            <p className="flex items-center gap-2"><Check className="w-4 h-4 text-[#FFEB12] shrink-0" /> Vehículo propio o autorizado (Moto, Auto o Motocar)</p>
          </div>
          <a
            href={`https://wa.me/${SUPPORT_WA}?text=Hola%20LlamaGO,%20quiero%20trabajar%20como%20conductor`}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-3.5 bg-[#FFEB12] text-[#090A08] font-black rounded-2xl text-xs flex items-center justify-center gap-2"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Consultar por WhatsApp (+591 73996252)</span>
          </a>
        </div>
      </IosModal>

      <DriverVehicleModal isOpen={showVehicleModal} onClose={() => setShowVehicleModal(false)} />
    </div>
  );
};
