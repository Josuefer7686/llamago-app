'use client';

import { regionAt } from '@/lib/regions';
import { enablePushDetailed, pushPermission, syncPush, showDriverOnlineNotification, clearDriverOnlineNotification, type PushEnableResult } from '@/services/pushClient';
import { useState, useEffect, useRef } from 'react';
import { useAppStore, LocationPoint } from '@/store/useAppStore';
import { MapView } from '@/components/map/MapView';
import { 
  Power, Navigation, MapPin, MessageSquare, Check, X, Clock, DollarSign, User, Bike, ChevronRight, AlertCircle, QrCode, Sparkles, Wrench, AlertTriangle, TrendingUp, TrendingDown, Gift, Bell, BellOff 
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { haptics } from '@/utils/haptics';
import { openRewards } from '@/components/rewards/rewardsStore';
import { WeeklyTopDriversSheet } from '@/components/driver/WeeklyTopDriversSheet';
import { audio } from '@/utils/audio';
import { calculateBearing, calculateDistanceMeters } from '@/utils/geo';
import { GpsSpeedometer } from '@/lib/gpsSpeed';

import { apiService, realtimeSyncBus, DRIVER_HEARTBEAT_MS } from '@/services/apiService';
import { DriverWalletTutorialModal } from '@/components/modals/DriverWalletTutorialModal';
import { QrTopupModal } from '@/components/modals/QrTopupModal';
import { NegotiationChatModal } from '@/components/modals/NegotiationChatModal';
import { useSurge } from '@/hooks/useSurge';
import { SurgeBanner } from '@/components/passenger/SurgeBanner';
import { auth } from '@/lib/firebase';
import { IosModal } from '@/components/shared/IosModal';
import { useTripMeter, clearTripMeter } from '@/hooks/useTripMeter';
import { TaxiMeter } from '@/components/shared/TaxiMeter';
import { fmtBs, meterRule, pickupFee } from '@/lib/fares';
import { useFares } from '@/hooks/useFares';
import { fmtDist, rideVisibility } from '@/lib/dispatch';
import { HuntCard } from '@/components/driver/HuntCard';
import { DriverHomeJobsCard } from '@/components/driver/DriverHomeJobsCard';
import { usePassengersOnline } from '@/hooks/usePassengersOnline';
import { startNav } from '@/lib/nav/store';
import { VehicleIcon } from '@/components/ui/VehicleIcon';
import { VehicleType } from '@/services/mockData';
import { tripCongrats } from '@/lib/tripCount';

export const DriverHome = () => {
  const { 
    user, currentLocation, setCurrentLocation,
    driverState, setDriverState, 
    driverOnlineWanted, driverOnlineSince, setDriverOnlineWanted,
    pendingRequest, setPendingRequest,
    activeTrip, setActiveTrip,
    setActiveTab, addTripToHistory, preferences,
    setHasCompletedDriverTutorial, topUpWallet, deductWalletCommission,
    decrementFreeTrips, triggerMapRecenter
  } = useAppStore();

  const [bgPushState, setBgPushState] = useState<'unknown' | PushEnableResult['reason']>(() => {
    const p = pushPermission();
    return p === 'granted' ? 'granted' : p === 'denied' ? 'denied' : p === 'unsupported' ? 'unsupported' : 'unknown';
  });
  const [enablingBgPush, setEnablingBgPush] = useState(false);
  const autoResumedRef = useRef(false);

  const [countdown, setCountdown] = useState(15);
  const [showTutorial, setShowTutorial] = useState<boolean>(() => {
    return Boolean(user?.role === 'DRIVER' && !user?.hasCompletedDriverTutorial);
  });
  const [showQrModal, setShowQrModal] = useState(false);
  const [lowBalanceBanner, setLowBalanceBanner] = useState(false);
  // Felicitación al terminar un viaje: "Primer viaje del día…" con lo ganado hoy
  const [congrats, setCongrats] = useState<{ text: string; income: number } | null>(null);
  useEffect(() => {
    if (!congrats) return;
    const t = setTimeout(() => setCongrats(null), 6000);
    return () => clearTimeout(t);
  }, [congrats]);
  const [accepting, setAccepting] = useState(false);
  const [counterOfferOpen, setCounterOfferOpen] = useState(false);
  const [counterInc, setCounterInc] = useState(2);
  const [counterBusy, setCounterBusy] = useState(false);
  const [counterFeedback, setCounterFeedback] = useState<string | null>(null);
  const [hasHomeJobCard, setHasHomeJobCard] = useState(false);

  const handleSendCounterOffer = async (inc: number) => {
    if (!pendingRequest?.id || counterBusy) return;
    setCounterBusy(true);
    setCounterFeedback(null);
    haptics.impact();
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/ride-offers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ rideId: pendingRequest.id, action: 'offer', increment: inc }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        haptics.success();
        setCounterOfferOpen(false);
        setRequestNotice(`Propuesta enviada: Bs ${data.offer?.total ?? pendingRequest.price + inc} · Esperando al pasajero…`);
      } else {
        haptics.error();
        setCounterFeedback(data.error || 'No se pudo enviar la propuesta.');
      }
    } catch {
      haptics.error();
      setCounterFeedback('Error de conexión. Intenta nuevamente.');
    } finally {
      setCounterBusy(false);
    }
  };
  const [priceTrend, setPriceTrend] = useState<'up' | 'down' | null>(null);
  const [requestNotice, setRequestNotice] = useState<string | null>(null);

  const lastLocationRef = useRef<LocationPoint | null>(currentLocation);
  const speedometerRef = useRef(new GpsSpeedometer());
  const lastUploadOkRef = useRef<number>(0);
  const [liveSpeedKmh, setLiveSpeedKmh] = useState(0);
  const [networkSlow, setNetworkSlow] = useState(false);
  const isAcceptingRef = useRef(false);
  const driverStateRef = useRef(driverState);
  const activeTripRef = useRef(activeTrip);
  const pendingRequestRef = useRef(pendingRequest);
  const lastAlertedRideIdRef = useRef<string | null>(null);
  const openedRideRef = useRef<string | null>(null);
  const acceptedAtMsRef = useRef<number>(0);

  useEffect(() => {
    driverStateRef.current = driverState;
    activeTripRef.current = activeTrip;
    pendingRequestRef.current = pendingRequest;
  }, [driverState, activeTrip, pendingRequest]);

  // Rejected ride IDs for this driver session (en caso de ser rechazado, no volver a mostrar al mismo conductor)
  const [rejectedRideIds, setRejectedRideIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = sessionStorage.getItem('llamago_rejected_rides');
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  });

  useEffect(() => {
    if (!requestNotice) return;
    const t = setTimeout(() => setRequestNotice(null), 4000);
    return () => clearTimeout(t);
  }, [requestNotice]);

  const markRideAsRejected = (rideId: string) => {
    setRejectedRideIds((prev) => {
      if (prev.includes(rideId)) return prev;
      const updated = [...prev, rideId];
      try {
        sessionStorage.setItem('llamago_rejected_rides', JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });
  };

  const isOnline = driverState !== 'OFFLINE';
  const waiting = driverState === 'ONLINE' || driverState === 'OFFLINE';
  const passengersOnline = usePassengersOnline(waiting);
  const surge = useSurge();
  // Taxímetro: si el destino no tiene punto en el mapa, el precio se mide con el GPS desde "Iniciar viaje"
  useFares(); // trae las tarifas del panel (recojo lejano, etc.)
  // Lo que se suma aparte del taxímetro: recojo lejano + multa pendiente del pasajero (ya incluidos en el precio del viaje)
  const meterExtra = (Number((activeTrip as any)?.pickupFee) || 0);
  const tripMeter = useTripMeter(activeTrip?.id, activeTrip?.meter, driverState === 'TRIP_STARTED' && !!activeTrip?.meter, activeTrip?.meterKm || 0, meterExtra);
  const walletBalance = user?.walletBalance ?? 0.0;
  const freeTrips = user?.freeTripsRemaining ?? 0;

  const driverId = user?.id || (user?.phone ? 'drv-' + user.phone.replace(/[^0-9]/g, '') : 'drv-llamago');
  const driverName = user?.name || 'Conductor';
  const driverPhone = user?.phone || '';
  const motorcycle = user?.motorcycle || '';
  const plate = user?.plate || '';
  const rating = user?.rating ?? null;
  const trips = user?.trips ?? 0;
  const avatar = user?.avatar || '';

  // Check if first-time driver tutorial needs to open automatically
  useEffect(() => {
    if (user?.role === 'DRIVER' && !user?.hasCompletedDriverTutorial) {
      const timer = setTimeout(() => {
        setShowTutorial(true);
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [user?.role, user?.hasCompletedDriverTutorial]);

  const handleCloseTutorial = async () => {
    setShowTutorial(false);
    setHasCompletedDriverTutorial(true);
    if (user?.id) {
      await apiService.setDriverTutorialCompleted(user.id);
    }
  };

  // El saldo ya fue acreditado por el servidor al aprobar la recarga; aquí solo se limpia el aviso.
  const handleTopupSuccess = () => {
    setLowBalanceBanner(false);
  };

  const getAccurateLocation = (): Promise<LocationPoint> => {
    return new Promise((resolve) => {
      if (typeof window === 'undefined' || !('geolocation' in navigator)) {
        resolve(currentLocation || { lat: -11.0061, lng: -66.0747, name: 'Riberalta' });
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const freshLoc: LocationPoint = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            name: 'GPS en Vivo',
            address: 'Ubicación actual exacta',
          };
          setCurrentLocation(freshLoc);
          lastLocationRef.current = freshLoc;
          resolve(freshLoc);
        },
        () => {
          resolve(currentLocation || { lat: -11.0061, lng: -66.0747, name: 'Riberalta' });
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 }
      );
    });
  };

  const toggleOnline = async () => {
    haptics.impact();
    const nextOnlineState = !isOnline;

    if (nextOnlineState) {
      // Check if driver has sufficient wallet balance or free gift trips to work
      if (walletBalance <= 0 && freeTrips <= 0) {
        haptics.error();
        setLowBalanceBanner(true);
        setShowQrModal(true);
        return;
      }

      // Limpiar estados residuales previos para recibir solicitudes limpias
      setActiveTrip(null);
      setPendingRequest(null);
      setDriverOnlineWanted(true);
      setDriverState('ONLINE');

      // Pedir permiso de avisos push para que siga conectado incluso al cerrar la app
      const [pushRes, loc] = await Promise.all([
        enablePushDetailed(),
        getAccurateLocation(),
      ]);
      setBgPushState(pushRes.reason);

      const currentVehicleType: VehicleType = user?.vehicleType || 'MOTOTAXI';
      await apiService.setDriverOnlineStatus(
        driverId, driverName, driverPhone, motorcycle, plate, rating, loc, true, 0, 0, trips, avatar, currentVehicleType, useAppStore.getState().autoClass, pushRes.ok
      );
      if (pushRes.ok) void showDriverOnlineNotification();
    } else {
      setDriverOnlineWanted(false);
      setDriverState('OFFLINE');
      setPendingRequest(null);
      void clearDriverOnlineNotification();
      const loc = currentLocation || { lat: -11.0061, lng: -66.0747, name: 'Riberalta Centro' };
      const currentVehicleType: VehicleType = user?.vehicleType || 'MOTOTAXI';
      await apiService.setDriverOnlineStatus(
        driverId, driverName, driverPhone, motorcycle, plate, rating, loc, false, 0, 0, trips, avatar, currentVehicleType, useAppStore.getState().autoClass, false
      );
    }
  };

  // Botón directo para activar notificaciones en segundo plano si el conductor no las aceptó antes
  const handleEnableBgPush = async () => {
    if (enablingBgPush) return;
    setEnablingBgPush(true);
    haptics.selection();
    try {
      const res = await enablePushDetailed();
      setBgPushState(res.reason);
      if (res.ok && isOnline) {
        const loc = await getAccurateLocation();
        const currentVehicleType: VehicleType = user?.vehicleType || 'MOTOTAXI';
        await apiService.setDriverOnlineStatus(
          driverId, driverName, driverPhone, motorcycle, plate, rating, loc, true, 0, 0, trips, avatar, currentVehicleType, useAppStore.getState().autoClass, true
        );
        void showDriverOnlineNotification();
      }
    } finally {
      setEnablingBgPush(false);
    }
  };

  // Reconexión automática al volver a abrir la app (o al tocar una notificación push con la app cerrada)
  useEffect(() => {
    if (autoResumedRef.current || !driverId || user?.role !== 'DRIVER') return;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      // Si el conductor tocó "Desconectar" desde la notificación fija de arriba
      if (params.get('goOffline') === '1') {
        autoResumedRef.current = true;
        params.delete('goOffline');
        const rest = params.toString();
        window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : ''));
        setDriverOnlineWanted(false);
        setDriverState('OFFLINE');
        setPendingRequest(null);
        void clearDriverOnlineNotification();
        const loc = currentLocation || { lat: -11.0061, lng: -66.0747, name: 'Riberalta Centro' };
        const currentVehicleType: VehicleType = user?.vehicleType || 'MOTOTAXI';
        void apiService.setDriverOnlineStatus(
          driverId, driverName, driverPhone, motorcycle, plate, rating, loc, false, 0, 0, trips, avatar, currentVehicleType, useAppStore.getState().autoClass, false
        );
        return;
      }
      if (params.has('openRide')) {
        const openRide = params.get('openRide');
        params.delete('openRide');
        const rest = params.toString();
        window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : ''));
        // Si tocó un aviso de "subieron el precio" y el pedido ya no existe (se canceló o lo tomó otro),
        // se le avisa al conductor en vez de dejarlo mirando el mapa sin explicación.
        if (openRide) {
          openedRideRef.current = openRide;
          setTimeout(() => {
            if (openedRideRef.current === openRide) {
              openedRideRef.current = null;
              setRequestNotice('El pedido ya fue cancelado.');
            }
          }, 6000);
        }
      }
    }
    const withinShift = !driverOnlineSince || (Date.now() - driverOnlineSince) < 12 * 60 * 60 * 1000;
    if (!driverOnlineWanted || !withinShift) {
      if (driverOnlineWanted && !withinShift) {
        setDriverOnlineWanted(false);
        void clearDriverOnlineNotification();
      }
      return;
    }
    if (walletBalance <= 0 && freeTrips <= 0) {
      setDriverOnlineWanted(false);
      void clearDriverOnlineNotification();
      return;
    }
    autoResumedRef.current = true;
    if (driverState === 'OFFLINE') setDriverState('ONLINE');
    void (async () => {
      await syncPush();
      const pushOk = pushPermission() === 'granted';
      setBgPushState(pushOk ? 'granted' : pushPermission() === 'denied' ? 'denied' : 'unknown');
      const loc = await getAccurateLocation();
      const currentVehicleType: VehicleType = user?.vehicleType || 'MOTOTAXI';
      await apiService.setDriverOnlineStatus(
        driverId, driverName, driverPhone, motorcycle, plate, rating, loc, true, 0, 0, trips, avatar, currentVehicleType, useAppStore.getState().autoClass, pushOk
      );
      if (pushOk) void showDriverOnlineNotification();
    })();
  }, [driverId, user?.role, driverOnlineWanted, driverOnlineSince, walletBalance, freeTrips, driverState, setDriverState, setDriverOnlineWanted]);

  // Mantener notificación fija silenciosa arriba cuando el conductor minimiza o cierra la app estando conectado
  useEffect(() => {
    if (!isOnline || bgPushState !== 'granted') {
      if (!isOnline) void clearDriverOnlineNotification();
      return;
    }
    void showDriverOnlineNotification();
    const keep = () => {
      if (document.hidden) void showDriverOnlineNotification();
    };
    const onHide = () => { void showDriverOnlineNotification(); };
    document.addEventListener('visibilitychange', keep);
    window.addEventListener('pagehide', onHide);
    return () => {
      document.removeEventListener('visibilitychange', keep);
      window.removeEventListener('pagehide', onHide);
    };
  }, [isOnline, bgPushState]);

  // Mantener pantalla encendida (WakeLock) mientras el conductor está conectado con la app abierta
  useEffect(() => {
    if (!isOnline || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let lock: any = null;
    let dead = false;
    const acquire = async () => {
      if (dead || document.hidden) return;
      try { lock = await (navigator as any).wakeLock.request('screen'); } catch { /* navegador sin soporte o batería baja */ }
    };
    void acquire();
    const onVis = () => { if (!document.hidden) void acquire(); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      dead = true;
      document.removeEventListener('visibilitychange', onVis);
      try { lock?.release?.(); } catch { /* ok */ }
    };
  }, [isOnline]);

  // 1. Real GPS Location Tracker when ONLINE with Maximum Accuracy (100% Real GPS, No Simulation)
  useEffect(() => {
    if (!isOnline || typeof window === 'undefined') return;
    if (!('geolocation' in navigator)) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const newCoords: LocationPoint = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          name: 'Conductor en Ruta',
          address: 'GPS en Vivo',
        };

        let heading = pos.coords.heading ?? 0;
        if (lastLocationRef.current) {
          const dist = calculateDistanceMeters(
            lastLocationRef.current.lat,
            lastLocationRef.current.lng,
            newCoords.lat,
            newCoords.lng
          );
          if (dist >= 1.0) {
            heading = calculateBearing(
              lastLocationRef.current.lat,
              lastLocationRef.current.lng,
              newCoords.lat,
              newCoords.lng
            );
          }
        }

        lastLocationRef.current = newCoords;
        setCurrentLocation(newCoords);
        const speedKmh = speedometerRef.current.update({
          lat: newCoords.lat,
          lng: newCoords.lng,
          speedMps: pos.coords.speed,
          accuracyMeters: pos.coords.accuracy,
          timestampMs: pos.timestamp,
        });
        setLiveSpeedKmh(speedKmh);
        void apiService.updateDriverLocation(driverId, newCoords, heading, Math.round(speedKmh)).then((ok) => {
          if (ok) {
            lastUploadOkRef.current = Date.now();
            setNetworkSlow(false);
          } else if (lastUploadOkRef.current > 0 && Date.now() - lastUploadOkRef.current > 25_000) {
            setNetworkSlow(true);
          }
        });
      },
      (err) => console.warn('Driver geolocation watch error:', err),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [isOnline, driverId, setCurrentLocation]);

  // Latido de presencia: mientras está en línea avisa cada 30 s que sigue conectado,
  // incluso mientras el navegador permita temporizadores en segundo plano; al volver al frente
  // refresca de inmediato su ubicación y presencia.
  useEffect(() => {
    if (!isOnline || !driverId) return;
    const beat = () => {
      apiService.touchDriverPresence(driverId);
    };
    const onVisible = () => {
      if (!document.hidden) {
        apiService.touchDriverPresence(driverId);
        void getAccurateLocation().then((loc) => {
          apiService.updateDriverLocation(driverId, loc, 0, 0);
        });
      }
    };
    beat();
    const t = setInterval(() => {
      beat();
      if (lastUploadOkRef.current > 0) {
        setNetworkSlow(Date.now() - lastUploadOkRef.current > 25_000);
      }
    }, DRIVER_HEARTBEAT_MS);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isOnline, driverId]);

  // Subscribe to active trip updates (e.g. negotiation, payment, fare updates, or cancellation)
  useEffect(() => {
    if (!activeTrip?.id) return;
    const tripId = activeTrip.id;

    const unsubscribe = apiService.subscribeToRide(tripId, (rideData) => {
      if (!rideData) return;

      // Si el viaje fue cancelado, expirado o ya completado (p. ej. al reabrir la app)
      if (rideData.status === 'CANCELLED' || rideData.status === 'COMPLETED') {
        if (rideData.status === 'CANCELLED') haptics.error();
        setDriverState('ONLINE');
        setActiveTrip(null);
        setPendingRequest(null);
        lastAlertedRideIdRef.current = null;
        return;
      }

      if (rideData.status === 'GOING_TO_PASSENGER' && (driverStateRef.current === 'NEGOTIATING' || driverStateRef.current === 'OFFLINE' || driverStateRef.current === 'ONLINE')) {
        setDriverState('GOING_TO_PASSENGER');
      } else if (rideData.status === 'TRIP_STARTED' && driverStateRef.current !== 'TRIP_STARTED') {
        setDriverState('TRIP_STARTED');
      }

      // Si la negociación fue liberada o cancelada por el pasajero:
      // Solo regresar a ONLINE si el viaje ya no nos corresponde (sin chofer o con otro chofer)
      if (rideData.status === 'SEARCHING_DRIVER') {
        // Si el chofer acaba de aceptar este viaje en los últimos 12 segundos, NO abortar (evitar lecturas no sincronizadas de Firestore)
        const elapsedSinceAccept = Date.now() - (acceptedAtMsRef.current || 0);
        if (elapsedSinceAccept < 12000) {
          return;
        }

        if (!rideData.driverId || (rideData.driverId && rideData.driverId !== driverId)) {
          setDriverState('ONLINE');
          setActiveTrip(null);
          return;
        }
      }

      setActiveTrip({
        ...(activeTripRef.current || {}),
        ...rideData,
      } as any);
    });
    return () => unsubscribe();
  }, [activeTrip?.id, driverId, setDriverState, setActiveTrip]);

  // Subscribe to real-time pending ride requests in Firestore & RealtimeSyncBus while ONLINE
  useEffect(() => {
    if (!isOnline) {
      lastAlertedRideIdRef.current = null;
      return;
    }

    const driverVehicleType: VehicleType = user?.vehicleType || 'MOTOTAXI';
    // Reparto por oleadas: una solicitud se vuelve visible cuando su círculo (que crece con los segundos)
    // alcanza a este conductor. Se re-evalúa cada 3 s aunque no cambie nada en la base.
    let latest: any[] = [];
    const createdMs = (r: any) => r.createdAtMs || (typeof r.createdAt?.toMillis === 'function' ? r.createdAt.toMillis() : (r.createdAt?.seconds ? r.createdAt.seconds * 1000 : 0));
    const handle = (pendingRides: any[]) => {
      // El conductor tocó un aviso: si el pedido sigue vivo, no hay nada que avisar.
      if (openedRideRef.current && pendingRides.some((r) => r.id === openedRideRef.current)) {
        openedRideRef.current = null;
      }
      // Filtrar solicitudes que este chofer específico ya rechazó
      let rejected: string[] = [];
      try {
        const raw = sessionStorage.getItem('llamago_rejected_rides');
        if (raw) rejected = JSON.parse(raw);
      } catch (e) {}
      const allRejected = Array.from(new Set([...rejectedRideIds, ...rejected]));
      const me = useAppStore.getState().currentLocation;
      const nowMs = Date.now();
      const availableRides = pendingRides
        .filter((r) => !allRejected.includes(r.id))
        // cada ciudad es su propio cajón: solo viajes de la región donde está el conductor
        .filter((r) => !me || !r.pickup || regionAt(r.pickup.lat, r.pickup.lng) === regionAt(me.lat, me.lng))
        .map((r) => ({ r, v: rideVisibility(me, r.pickup, createdMs(r), nowMs, r.tier, useAppStore.getState().autoClass) }))
        .filter((x) => x.v.visible)
        // el más cercano primero
        .sort((a, b) => (a.v.km ?? 99) - (b.v.km ?? 99))
        .map((x) => ({ ...x.r, dispatch: { km: x.v.km, tier: x.v.tier, eta: x.v.eta } }));

      const store = useAppStore.getState();
      const currentState = store.driverState;
      const currentActiveTrip = store.activeTrip;
      const currentPending = store.pendingRequest;

      // Solo ignorar si el conductor ya tiene un viaje activo en curso
      const isTripOngoing = currentActiveTrip && (
        currentActiveTrip.status === 'NEGOTIATING' || 
        currentActiveTrip.status === 'GOING_TO_PASSENGER' || 
        currentActiveTrip.status === 'TRIP_STARTED'
      );

      if (isTripOngoing) {
        lastAlertedRideIdRef.current = null;
        return;
      }

      // Si el chofer ya está viendo la tarjeta de solicitud entrante:
      if (currentState === 'RIDE_REQUEST' && currentPending && !isAcceptingRef.current) {
        const matchingRide = pendingRides.find((r) => r.id === currentPending.id);
        if (!matchingRide || (matchingRide.driverId && matchingRide.driverId !== driverId)) {
          // El pasajero canceló o la tomó otro conductor
          setRequestNotice(matchingRide ? 'Otro conductor tomó este viaje.' : 'El pasajero canceló la solicitud.');
          setPendingRequest(null);
          setDriverState('ONLINE');
          lastAlertedRideIdRef.current = null;
          return;
        }
        // El pasajero subió o bajó su oferta: se ve en vivo
        const livePrice = Number(matchingRide.price);
        if (Number.isFinite(livePrice) && livePrice > 0 && livePrice !== currentPending.price) {
          setPriceTrend(livePrice > currentPending.price ? 'up' : 'down');
          setPendingRequest({ ...currentPending, price: livePrice });
          setCountdown(15);
          haptics.impact();
        }
        return;
      }

      if (availableRides.length > 0 && currentState === 'ONLINE') {
        const req = availableRides[0];

        // Anti-loop: si ya alertó esta misma solicitud, no volver a disparar audio ni reiniciar countdown
        if (lastAlertedRideIdRef.current === req.id && currentPending?.id === req.id) {
          return;
        }

        lastAlertedRideIdRef.current = req.id;
        setPriceTrend(null);
        setRequestNotice(null);
        setPendingRequest({
          id: req.id,
          pickup: req.pickup,
          destination: req.destination,
          price: Number(req.price) || 10,
          distanceKm: req.distanceKm || 2.5,
          durationMin: req.durationMin || 7,
          passengerName: req.passengerName || 'Pasajero LlamaGO',
          passengerPhone: req.passengerPhone || '+591 70000000',
          passengerRating: 5.0,
          serviceType: req.serviceType || 'MOTOTAXI',
          paymentMethod: req.paymentMethod || 'CASH',
          paymentStatus: req.paymentStatus || 'PENDING',
          ...(req.meter ? { meter: req.meter, meterKm: 0 } : {}),
          ...(req.tier ? { tier: req.tier } : {}),
          dispatch: req.dispatch,
        });
        haptics.driverIncoming();
        audio.driverIncomingRequest();
        // Oportunidad ideal: el pasajero está a pocas cuadras → alerta más fuerte
        if (req.dispatch?.tier === 'golden') {
          haptics.heavy();
          setTimeout(() => { audio.driverIncomingRequest(); haptics.heavy(); }, 450);
        }
        setDriverState('RIDE_REQUEST');
        setCountdown(15);
      }
    };
    const unsubscribe = apiService.subscribeToPendingRides((rides) => { latest = rides; handle(rides); }, driverVehicleType);
    const tick = setInterval(() => handle(latest), 3000);

    return () => { unsubscribe(); clearInterval(tick); };
  }, [isOnline, rejectedRideIds, user?.vehicleType, driverId, setPendingRequest, setDriverState]);

  // Request countdown timer with sound & haptic alerts
  useEffect(() => {
    if (driverState === 'RIDE_REQUEST') {
      const interval = setInterval(() => {
        if (isAcceptingRef.current) return;
        setCountdown((prev) => {
          if (prev <= 1) {
            if (pendingRequestRef.current?.id) {
              markRideAsRejected(pendingRequestRef.current.id);
            }
            lastAlertedRideIdRef.current = null;
            setDriverState('ONLINE');
            setPendingRequest(null);
            return 15;
          }

          const nextVal = prev - 1;
          if (nextVal <= 5) {
            haptics.driverUrgent5s();
            audio.driverUrgentWarning();
          } else {
            haptics.countdownTick();
            audio.driverCountdownTick();
          }

          return nextVal;
        });
      }, 1000);

      return () => clearInterval(interval);
    }
  }, [driverState, setDriverState, setPendingRequest]);

  /** Km por calle del conductor al pasajero (la línea recta ya viene en `dispatch.km`; calle ≈ ×1,3). */
  const pickupKmOf = (r: any): number | null => (r?.dispatch?.km != null ? Math.round(r.dispatch.km * 1.3 * 10) / 10 : null);

  const handleAcceptRequest = async () => {
    if (!pendingRequest || isAcceptingRef.current) return;
    isAcceptingRef.current = true;
    setAccepting(true);
    haptics.heavy();

    const rideToAccept = pendingRequest;
    const driverData = {
      id: driverId,
      name: driverName,
      phone: driverPhone,
      rating: rating,
      trips: trips,
      avatar: user?.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=150&q=80',
      motorcycle,
      plate,
      vehicleType: user?.vehicleType || 'MOTOTAXI',
      currentLocation: currentLocation || { lat: -11.0061, lng: -66.0747 },
    };

    try {
      // Acepta al precio que está viendo; si cambió justo ahora o ya la tomaron, avisa.
      const result = await apiService.acceptRide(rideToAccept.id, driverData as any, rideToAccept.price, {
        km: pickupKmOf(rideToAccept),
        from: currentLocation ? { lat: currentLocation.lat, lng: currentLocation.lng } : null,
      });

      if (result.ok) {
        audio.driverTripAccepted();
        acceptedAtMsRef.current = Date.now();
        lastAlertedRideIdRef.current = rideToAccept.id;
        setActiveTrip({
          ...rideToAccept,
          price: result.price,
          proposedPrice: result.price,
          baseFare: rideToAccept.price,
          pickupFee: result.pickupFee,
          pickupKm: pickupKmOf(rideToAccept),
          fareAgreed: true,
          status: 'GOING_TO_PASSENGER',
          driverId: driverData.id,
          driverName: driverData.name,
          driverPhone: driverData.phone,
          driverRating: driverData.rating,
          motorcycle: driverData.motorcycle,
          plate: driverData.plate,
          driver: driverData,
          acceptedAtMs: Date.now(),
        } as any);
        setDriverState('GOING_TO_PASSENGER');
        setPendingRequest(null);
      } else if (result.reason === 'PRICE_CHANGED' && result.price) {
        haptics.error();
        setPriceTrend(result.price > rideToAccept.price ? 'up' : 'down');
        setPendingRequest({ ...rideToAccept, price: result.price });
        setCountdown(15);
        setRequestNotice(`El pasajero cambió su oferta a ${result.price} Bs. Revísala y acepta de nuevo.`);
      } else if (result.reason === 'ERROR') {
        haptics.error();
        setRequestNotice('No se pudo aceptar. Revisa tu conexión e inténtalo otra vez.');
      } else {
        haptics.error();
        markRideAsRejected(rideToAccept.id);
        lastAlertedRideIdRef.current = null;
        setPendingRequest(null);
        setDriverState('ONLINE');
        setRequestNotice(
          result.reason === 'EXPIRED'
            ? 'El pasajero salió de la app · el pedido ya venció.'
            : result.reason === 'GONE'
            ? 'El pasajero canceló la solicitud.'
            : 'Otro conductor tomó este viaje.'
        );
      }
    } catch (err) {
      console.warn('Error accepting ride:', err);
      setRequestNotice('No se pudo aceptar. Inténtalo otra vez.');
    } finally {
      isAcceptingRef.current = false;
      setAccepting(false);
    }
  };

  const handleRejectRequest = () => {
    haptics.error();
    if (pendingRequest?.id) {
      markRideAsRejected(pendingRequest.id);
    }
    lastAlertedRideIdRef.current = null;
    setPendingRequest(null);
    setDriverState('ONLINE');
  };

  const [confirmUndo, setConfirmUndo] = useState(false);
  const [confirmDriverCancel, setConfirmDriverCancel] = useState(false);
  const [cancellingTrip, setCancellingTrip] = useState(false);

  const handleDriverCancelTrip = async () => {
    if (!activeTrip?.id || cancellingTrip) return;
    setCancellingTrip(true);
    haptics.error();
    const id = activeTrip.id;
    try {
      setConfirmDriverCancel(false);
      setFarStartM(null);
      markRideAsRejected(id);
      lastAlertedRideIdRef.current = null;
      setActiveTrip(null);
      setPendingRequest(null);
      setDriverState('ONLINE');
      await apiService.cancelRideRequest(id);
    } finally {
      setCancellingTrip(false);
    }
  };
  const handleUndoStart = async () => {
    if (!activeTrip?.id) return;
    haptics.impact();
    setConfirmUndo(false);
    tripMeter.reset();
    setDriverState('GOING_TO_PASSENGER');
    await apiService.undoTripStart(activeTrip.id);
  };

  // Aviso si toca «Iniciar viaje» lejos del pasajero (error típico: iniciar al aceptar y la app pasa a mostrar el destino).
  const [farStartM, setFarStartM] = useState<number | null>(null);
  const handleStartPassengerTrip = async (confirmed = false) => {
    if (!confirmed && activeTrip?.pickup && currentLocation && activeTrip.serviceType !== 'REMOLCADA') {
      const d = calculateDistanceMeters(currentLocation.lat, currentLocation.lng, activeTrip.pickup.lat, activeTrip.pickup.lng);
      if (Number.isFinite(d) && d > 300) { haptics.heavy(); setFarStartM(Math.round(d)); return; }
    }
    setFarStartM(null);
    haptics.impact();
    setDriverState('TRIP_STARTED');
    if (activeTrip?.id) {
      await apiService.updateRideStatus(activeTrip.id, 'TRIP_STARTED');
    }
  };

  // Driver approves QR payment receipt
  const handleApproveQrPayment = async () => {
    haptics.success();
    audio.driverTripAccepted();
    if (activeTrip?.id) {
      await apiService.confirmRideQrPayment(activeTrip.id);
      setActiveTrip({
        ...activeTrip,
        paymentStatus: 'CONFIRMED',
      });
    }
  };

  const handleFinishDriverTrip = async () => {
    haptics.success();
    audio.driverTripAccepted();
    // Con taxímetro, el precio final es lo que marcó (km reales); si no, el precio fijo
    const finalPrice = activeTrip?.meter && tripMeter.price != null ? tripMeter.price : activeTrip?.price || 10;
    if (activeTrip?.id && activeTrip.meter) clearTripMeter(activeTrip.id);
    if (activeTrip?.id) {
      await apiService.completeDriverTrip(activeTrip.id, {
        passengerId: (activeTrip as any).passengerId || '',
        passengerName: activeTrip.passengerName || 'Pasajero',
        passengerPhone: activeTrip.passengerPhone || '',
        driverId: driverId,
        driverName: driverName,
        driverPhone: driverPhone,
        vehicle: motorcycle,
        price: finalPrice,
        ...(activeTrip.meter ? { meterKm: Math.round(tripMeter.km * 1000) / 1000 } : {}),
        pickup: activeTrip.pickup?.name || 'Origen',
        destination: activeTrip.destination?.name || 'Destino',
        status: 'COMPLETED',
      });
    }
    if (activeTrip) {
      addTripToHistory({
        id: activeTrip.id,
        date: 'Hoy',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        pickup: activeTrip.pickup.name || 'Origen',
        destination: activeTrip.destination.name || 'Destino',
        price: finalPrice,
        driverName: activeTrip.passengerName || 'Pasajero',
        driverRating: typeof rating === 'number' ? rating : 5,
        motorcycle: motorcycle,
        status: 'COMPLETED',
        group: 'TODAY',
      });
    }

    // Contador del día (viajes + ganancias) con felicitación
    if (activeTrip?.id && driverId) {
      try {
        const box = await apiService.getDriverBox(driverId);
        const today = box.trips.filter((t) => t.date === 'Hoy' || t.isoDate === new Date().toISOString().slice(0, 10));
        if (today.length > 0) {
          haptics.success();
          setCongrats({ text: tripCongrats(today.length), income: today.reduce((a, t) => a + (Number(t.price) || 0), 0) });
        }
      } catch { /* sin felicitación */ }
    }

    // Commission logic: Check if driver has gift free trips remaining
    if (freeTrips > 0) {
      decrementFreeTrips();
      if (user?.id) {
        await apiService.decrementDriverFreeTrips(user.id, freeTrips);
      }
    } else {
      // Deduct 1 BOB commission from driver wallet
      deductWalletCommission(1.0);
      if (user?.id) {
        await apiService.deductTripCommission(user.id, walletBalance, 1.0);
      }

      // If new balance will be 0 or less, notify driver
      if (walletBalance - 1.0 <= 0) {
        setDriverOnlineWanted(false);
        setDriverState('OFFLINE');
        setLowBalanceBanner(true);
        setShowQrModal(true);
        setActiveTrip(null);
        setPendingRequest(null);
        void clearDriverOnlineNotification();
        const loc = currentLocation || { lat: -11.0061, lng: -66.0747, name: 'Riberalta Centro' };
        const currentVehicleType: VehicleType = user?.vehicleType || 'MOTOTAXI';
        void apiService.setDriverOnlineStatus(
          driverId, driverName, driverPhone, motorcycle, plate, rating, loc, false, 0, 0, trips, avatar, currentVehicleType, useAppStore.getState().autoClass, false
        );
        return;
      }
    }

    setDriverState('ONLINE');
    setActiveTrip(null);
    setPendingRequest(null);
  };

  return (
    <div className="w-full h-full relative flex flex-col justify-between overflow-hidden">
      {/* Map Background */}
      <div className="absolute inset-0 z-0">
        <MapView />
      </div>

      {congrats && (
        <div role="status" className="pointer-events-none absolute inset-x-0 top-0 z-50 flex justify-center px-4 pt-safe">
          <div className="mt-3 w-full max-w-sm rounded-2xl border border-gold-primary/50 bg-surface/95 px-4 py-3 text-center shadow-2xl backdrop-blur">
            <p className="text-sm font-extrabold text-gold-light">{congrats.text}</p>
            <p className="mt-0.5 text-xs text-text-secondary">Hoy llevas Bs {congrats.income.toFixed(2)}</p>
          </div>
        </div>
      )}

      {/* Top Header Toggle Status */}
      <div className="relative z-10 pt-safe px-3 pt-3 pointer-events-none space-y-2 sm:px-4 sm:pt-4">
        <div className="flex items-center justify-between gap-1.5 pointer-events-auto">
          <div className="flex min-w-0 items-center gap-1.5 px-2.5 py-1.5 rounded-2xl bg-surface/90 border border-gold-primary/30 backdrop-blur-md shadow-lg">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/icon-192.png"
              alt="LlamaGO"
              className="w-6 h-6 shrink-0 object-cover rounded-lg"
            />
            <div className={`w-2 h-2 shrink-0 rounded-full ${isOnline ? 'bg-gold-primary animate-pulse' : 'bg-text-secondary'}`} />
            <span className="truncate whitespace-nowrap text-[11px] font-bold uppercase tracking-wide">
              {isOnline ? 'En línea' : 'Fuera de línea'}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {/* Free Trips Gift Badge */}
            {freeTrips > 0 && (
              <button
                onClick={() => { haptics.selection(); openRewards(); }}
                aria-label={`${freeTrips} viajes gratis. Abrir recompensas`}
                className="px-2 py-1.5 rounded-2xl bg-gradient-to-r from-gold-primary/20 to-gold-light/20 border border-gold-primary text-gold-primary backdrop-blur-md text-[11px] font-black whitespace-nowrap flex items-center gap-1 shadow-lg active:scale-95"
              >
                <Gift className="w-3.5 h-3.5 shrink-0" />
                <span>{freeTrips}</span>
              </button>
            )}

            {/* Quick Wallet Balance Pill */}
            <button
              onClick={() => setActiveTab('INCOME')}
              className="px-2.5 py-1.5 rounded-2xl bg-surface/90 border border-gold-primary/40 text-gold-primary backdrop-blur-md text-[11px] font-black whitespace-nowrap tabular-nums flex items-center gap-1 shadow-lg active:scale-95"
            >
              <DollarSign className="w-3.5 h-3.5 shrink-0" />
              <span>{walletBalance.toFixed(2)}</span>
            </button>

            {/* ONLINE TOGGLE BUTTON */}
            <button
              onClick={toggleOnline}
              className={`px-3 py-1.5 rounded-2xl font-black text-[11px] uppercase tracking-wide whitespace-nowrap flex items-center gap-1 shadow-lg transition active:scale-95 ${
                isOnline 
                  ? 'bg-surface-2 border border-gold-primary/40 text-gold-primary hover:bg-surface' 
                  : 'bg-gold-primary text-background shadow-gold-primary/25 hover:bg-gold-light'
              }`}
            >
              <Power className="w-3.5 h-3.5 shrink-0" />
              <span>{isOnline ? 'Salir' : 'Conectar'}</span>
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <WeeklyTopDriversSheet driverId={user?.id} />
          {waiting && (
            <div role="status" className="pointer-events-none inline-flex items-center gap-2 rounded-2xl border border-blue-400/40 bg-surface/90 px-3 py-1.5 text-xs font-bold shadow-lg backdrop-blur-md">
              <span className="h-2.5 w-2.5 rounded-full bg-blue-500" aria-hidden />
              {passengersOnline.count === 0 ? 'Ningún pasajero en línea ahora' : passengersOnline.count === 1 ? '1 pasajero en línea' : `${passengersOnline.count} pasajeros en línea`}
            </div>
          )}
        </div>
        {isOnline && (driverState === 'GOING_TO_PASSENGER' || driverState === 'TRIP_STARTED' || hasHomeJobCard || liveSpeedKmh >= 2.5 || networkSlow) && (
          <div className={`pointer-events-none inline-flex items-center gap-1.5 rounded-2xl border bg-surface/90 px-2.5 py-1 text-[11px] font-bold backdrop-blur-md ${networkSlow ? 'border-gold-primary/45 text-gold-light' : 'border-white/10 text-white'}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${networkSlow ? 'bg-gold-primary' : 'bg-emerald-400'}`} aria-hidden />
            <span className="tabular-nums">{liveSpeedKmh >= 2.5 ? `${Math.round(liveSpeedKmh)} km/h` : '0 km/h'}</span>
            {networkSlow && <span className="text-[10px] font-semibold text-gold-light">· Internet lento (GPS local)</span>}
          </div>
        )}
        {(surge.raining || surge.night) && (
          <div className="pointer-events-auto"><SurgeBanner surge={surge} extra={0} driver /></div>
        )}

        {/* Low balance warning floating banner (solo si no tiene saldo Y tampoco tiene viajes gratis) */}
        {lowBalanceBanner && walletBalance <= 0 && freeTrips <= 0 && (
          <div className="pointer-events-auto max-w-[430px] mx-auto p-3 rounded-2xl bg-rose-500/90 text-white text-xs font-semibold flex items-center justify-between shadow-xl backdrop-blur-md animate-bounce">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Saldo 0.00 BOB. ¡Recarga para conectarte!</span>
            </div>
            <button
              onClick={() => setShowQrModal(true)}
              className="px-2.5 py-1 bg-white text-rose-600 rounded-lg text-[10px] font-black uppercase tracking-wider"
            >
              Recargar
            </button>
          </div>
        )}
      </div>

      {/* FLOATING GPS RECENTER BUTTON FOR DRIVER */}
      <div className="relative z-20 px-4 w-full max-w-[430px] mx-auto flex justify-end pointer-events-none mb-2.5 mt-auto">
        <button
          onClick={() => {
            haptics.selection();
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('llamago:recenter_map'));
            }
            triggerMapRecenter();
          }}
          className="pointer-events-auto p-3.5 rounded-2xl bg-surface/95 border-2 border-gold-primary/60 text-gold-primary shadow-[0_12px_30px_rgba(0,0,0,0.85),0_0_20px_rgba(252,234,13,0.35)] backdrop-blur-xl flex items-center justify-center transition active:scale-90 hover:bg-surface hover:border-gold-primary group"
          title="Centrar en mi ubicación GPS"
          aria-label="Centrar en mi ubicación GPS"
        >
          <Navigation className="w-5 h-5 group-hover:scale-110 transition stroke-[2.3]" />
        </button>
      </div>

      {/* Bottom Floating Cards */}
      <div className="relative z-10 pb-safe px-4 pb-4 w-full max-w-[430px] mx-auto">
        <DriverHomeJobsCard
          isOnline={isOnline}
          hasActiveTaxi={driverState !== 'ONLINE' && driverState !== 'OFFLINE'}
          onJobStateChange={setHasHomeJobCard}
        />
        <AnimatePresence>
          {/* OFFLINE */}
          {driverState === 'OFFLINE' && !hasHomeJobCard && (
            <motion.div
              key="offline"
              initial={{ y: 50, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 50, opacity: 0 }}
              className="p-5 rounded-3xl bg-surface/95 border border-border-custom backdrop-blur-xl shadow-2xl text-center space-y-3"
            >
              <div className="w-12 h-12 rounded-2xl bg-surface-2 border border-border-custom flex items-center justify-center text-text-secondary mx-auto">
                <Power className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Estás fuera de línea</h3>
                <p className="text-xs text-text-secondary mt-0.5">
                  {freeTrips > 0 
                    ? `¡Tienes ${freeTrips} viajes gratis de bienvenida sin comisión!`
                    : walletBalance <= 0 
                    ? 'Recarga tu saldo para volver a conectarte.' 
                    : user?.vehicleType === 'BICI'
                    ? 'Conéctate para recibir pedidos de delivery y mandados en bicicleta.'
                    : 'Conéctate para recibir solicitudes de viajes, delivery y mandados.'}
                </p>
              </div>

              <button
                onClick={toggleOnline}
                className="w-full py-3.5 bg-gold-primary hover:bg-gold-light text-background rounded-2xl font-black text-sm shadow-xl shadow-gold-primary/20 transition active:scale-95"
              >
                {freeTrips > 0 || walletBalance > 0 ? 'PONERME EN LÍNEA' : 'RECARGAR Y CONECTARME'}
              </button>
            </motion.div>
          )}

          {/* ONLINE - SEARCHING */}
          {driverState === 'ONLINE' && !hasHomeJobCard && (
            <motion.div
              key="online"
              initial={{ y: 50, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 50, opacity: 0 }}
              className="p-5 rounded-3xl bg-surface/95 border border-border-custom backdrop-blur-xl shadow-2xl space-y-3"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gold-primary/10 border border-gold-primary/30 flex items-center justify-center p-2 text-gold-primary">
                  <VehicleIcon type={user?.vehicleType || 'MOTOTAXI'} className="w-6 h-6 text-gold-primary stroke-[2.2] animate-pulse" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-gold-primary uppercase tracking-wider">
                    {user?.vehicleType === 'BICI'
                      ? 'Buscando delivery y mandados en bici...'
                      : user?.vehicleType === 'MOTOCAR'
                      ? 'Buscando cargas...'
                      : user?.vehicleType === 'TAXI_AUTO'
                      ? 'Buscando viajes en auto...'
                      : 'Buscando viajes...'}
                  </h3>
                  <p className="text-xs text-text-secondary">
                    {user?.vehicleType === 'BICI'
                      ? 'Conectado en bicicleta para deliveries y mandados (tú decides qué distancias aceptar).'
                      : 'Conectado para recibir taxis, deliveries y mandados.'}
                  </p>
                </div>
              </div>

              {/* Estado de conexión en segundo plano (avisos push con la app cerrada) */}
              {bgPushState === 'granted' ? (
                <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] font-semibold text-emerald-300">
                  <Bell className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                  <span>Activo en segundo plano · Puedes salir o cerrar la app, te avisaremos al instante si entra un viaje.</span>
                </div>
              ) : (
                <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-3 space-y-2">
                  <div className="flex items-start gap-2 text-[11px] text-amber-200 leading-snug">
                    <BellOff className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                    <span>
                      {bgPushState === 'ios_browser'
                        ? 'En iPhone, toca Compartir → «Agregar a inicio» y abre LlamaGO desde ahí para recibir viajes con la app cerrada.'
                        : bgPushState === 'denied'
                        ? 'Las notificaciones están bloqueadas. Actívalas en los ajustes de tu navegador para seguir conectado con la app cerrada.'
                        : 'Activa los avisos para seguir conectado y recibir viajes aunque cierres la app o uses WhatsApp.'}
                    </span>
                  </div>
                  {bgPushState !== 'ios_browser' && bgPushState !== 'denied' && bgPushState !== 'unsupported' && (
                    <button
                      type="button"
                      onClick={handleEnableBgPush}
                      disabled={enablingBgPush}
                      className="w-full py-2 rounded-xl bg-gold-primary hover:bg-gold-light text-background text-xs font-black transition active:scale-95 disabled:opacity-60"
                    >
                      {enablingBgPush ? 'Activando…' : 'Activar avisos en segundo plano'}
                    </button>
                  )}
                </div>
              )}

              <HuntCard here={currentLocation ? { lat: currentLocation.lat, lng: currentLocation.lng } : null} />
            </motion.div>
          )}

          {/* RIDE REQUEST POPUP */}
          {driverState === 'RIDE_REQUEST' && pendingRequest && (
            <motion.div
              key="request"
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="p-5 rounded-3xl bg-surface/95 border-2 border-gold-primary backdrop-blur-xl shadow-2xl space-y-4 relative overflow-hidden"
            >
              {/* Countdown Progress Bar */}
              <div className="absolute top-0 left-0 right-0 h-1 bg-surface-2">
                <div 
                  className="h-full bg-gold-primary transition-all ease-linear" 
                  style={{ width: `${(countdown / 15) * 100}%` }}
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs font-black text-gold-primary uppercase tracking-widest flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-gold-primary animate-ping" />
                  Nueva Solicitud ({countdown}s)
                </span>
                <div className="text-right">
                  <span
                    key={pendingRequest.price}
                    aria-live="polite"
                    className="inline-flex items-center gap-1 text-2xl font-black text-gold-primary tabular-nums animate-in zoom-in-90 duration-200"
                  >
                    {priceTrend === 'up' && <TrendingUp className="w-5 h-5 text-emerald-400" aria-label="Subió" />}
                    {priceTrend === 'down' && <TrendingDown className="w-5 h-5 text-rose-400" aria-label="Bajó" />}
                    {pendingRequest.meter && <span className="text-xs font-bold text-text-secondary">desde</span>}
                    {pendingRequest.price + pickupFee(pickupKmOf(pendingRequest))} Bs
                  </span>
                  {pickupFee(pickupKmOf(pendingRequest)) > 0 && (
                    <span className="block text-[10px] font-black text-emerald-300 uppercase tracking-wider">incluye recojo +{fmtBs(pickupFee(pickupKmOf(pendingRequest)))}</span>
                  )}
                  {pendingRequest.meter && (
                    <span className="block text-[10px] font-black text-sky-300 uppercase tracking-wider">Taxímetro · por km</span>
                  )}
                  {pendingRequest.serviceType === 'REMOLCADA' ? (
                    <span className="block text-[9px] font-black text-amber-400 uppercase tracking-wider flex items-center justify-end gap-1">
                      <Wrench className="w-3 h-3 text-amber-400" />
                      Auxilio / Remolcada
                    </span>
                  ) : pendingRequest.serviceType === 'MOTOCAR' ? (
                    <span className="block text-[9px] font-black text-gold-primary uppercase tracking-wider flex items-center justify-end gap-1">
                      <VehicleIcon type="MOTOCAR" className="w-3.5 h-3.5 text-gold-primary stroke-[2.2]" />
                      Carga & Flete
                    </span>
                  ) : pendingRequest.serviceType === 'TAXI_AUTO' ? (
                    <span className="block text-[9px] font-black text-gold-primary uppercase tracking-wider flex items-center justify-end gap-1">
                      <VehicleIcon type="TAXI_AUTO" className="w-3.5 h-3.5 text-gold-primary stroke-[2.2]" />
                      Taxi Auto
                    </span>
                  ) : pendingRequest.price > 10 ? (
                    <span className="block text-[9px] font-black text-amber-400 uppercase tracking-wider">
                      ⚡ ¡Oferta atractiva!
                    </span>
                  ) : null}
                </div>
              </div>

              {pickupFee(pickupKmOf(pendingRequest)) > 0 && (
                <p className="rounded-xl bg-emerald-500/15 px-3 py-2 text-[13px] font-semibold text-emerald-200">
                  🛵 Recojo lejano ({pickupKmOf(pendingRequest)?.toString().replace('.', ',')} km): <b>+{fmtBs(pickupFee(pickupKmOf(pendingRequest)))}</b> para ti, completo.
                </p>
              )}
              {pendingRequest.tier && pendingRequest.tier !== 'STANDARD' && (
                <p className="rounded-xl bg-gold-primary/15 px-3 py-2 text-[13px] font-bold text-gold-light">
                  {{ ECO: '🐢 Viaje Ahorro: el pasajero prefiere pagar menos', FAST: '⚡ Viaje Rápido: el pasajero quiere que llegues ya', COMFORT: '❄️ Viaje Confort: auto nuevo con aire acondicionado', PREMIUM: '⭐ Viaje Premium: el mejor auto' }[pendingRequest.tier as 'ECO'] ?? ''}
                </p>
              )}
              {pendingRequest.dispatch?.km != null && (
                pendingRequest.dispatch.tier === 'golden' ? (
                  <div className="relative overflow-hidden rounded-2xl border border-gold-primary bg-gold-primary/15 px-3 py-2.5 shadow-[0_0_24px_-6px_rgba(252,234,13,0.7)]">
                    <span className="absolute inset-0 animate-pulse bg-gold-primary/10" aria-hidden />
                    <p className="relative text-sm font-black uppercase tracking-wide text-gold-primary">⚡ Oportunidad ideal</p>
                    <p className="relative text-[13px] font-semibold text-white">El pasajero está a {fmtDist(pendingRequest.dispatch.km)} · llegas en ~{pendingRequest.dispatch.eta} min</p>
                  </div>
                ) : (
                  <p className={`rounded-xl px-3 py-2 text-[13px] font-semibold ${pendingRequest.dispatch.tier === 'near' ? 'bg-emerald-500/15 text-emerald-200' : 'bg-white/[0.05] text-text-secondary'}`}>
                    📍 Pasajero a {fmtDist(pendingRequest.dispatch.km)} · ~{pendingRequest.dispatch.eta} min{pendingRequest.dispatch.tier === 'near' ? ' · te llegó primero por estar cerca' : ''}
                  </p>
                )
              )}

              {requestNotice && (
                <p role="status" className="px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-sm font-semibold leading-snug">
                  {requestNotice}
                </p>
              )}

              {/* Passenger & Trip Info */}
              <div className="p-3.5 rounded-2xl bg-surface-2 border border-border-custom space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center p-2 ${
                      pendingRequest.serviceType === 'REMOLCADA'
                        ? 'bg-amber-500/20 border border-amber-500/40 text-amber-400'
                        : 'bg-gold-primary/20 border border-gold-primary/40 text-gold-primary'
                    }`}>
                      {pendingRequest.serviceType === 'REMOLCADA' ? (
                        <Wrench className="w-5 h-5 animate-pulse" />
                      ) : pendingRequest.serviceType ? (
                        <VehicleIcon type={pendingRequest.serviceType} className="w-6 h-6 stroke-[2.2]" />
                      ) : (
                        <User className="w-5 h-5" />
                      )}
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-white">{pendingRequest.passengerName}</h4>
                      <p className="text-xs text-text-secondary">★ {pendingRequest.passengerRating || 5.0} pasajero</p>
                    </div>
                  </div>
                  {pendingRequest.serviceType === 'REMOLCADA' ? (
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/40 text-[10px] font-black text-amber-400 uppercase tracking-wider">
                      Auxilio
                    </span>
                  ) : pendingRequest.serviceType === 'MOTOCAR' ? (
                    <span className="px-2 py-0.5 rounded-md bg-gold-primary/20 border border-gold-primary/40 text-[10px] font-black text-gold-primary uppercase tracking-wider">
                      Carga
                    </span>
                  ) : pendingRequest.serviceType === 'TAXI_AUTO' ? (
                    <span className="px-2 py-0.5 rounded-md bg-gold-primary/20 border border-gold-primary/40 text-[10px] font-black text-gold-primary uppercase tracking-wider">
                      Auto
                    </span>
                  ) : null}
                </div>

                {/* Distance & ETA from driver to passenger pickup */}
                {(() => {
                  const distToPickupMeters = (currentLocation && pendingRequest.pickup)
                    ? calculateDistanceMeters(currentLocation.lat, currentLocation.lng, pendingRequest.pickup.lat, pendingRequest.pickup.lng)
                    : Math.round(pendingRequest.distanceKm * 1000);
                  const distToPickupKm = (distToPickupMeters / 1000).toFixed(1);
                  const etaToPickupMin = Math.max(1, Math.round(distToPickupMeters / 333)); // ~20 km/h mototaxi
                  return (
                    <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-gold-primary/10 border border-gold-primary/30 text-xs">
                      <div className="flex items-center gap-1.5 text-gold-primary font-bold">
                        <Navigation className="w-3.5 h-3.5 shrink-0 animate-pulse text-gold-primary" />
                        <span>Para recoger:</span>
                      </div>
                      <div className="text-right font-black text-white flex items-center gap-1.5">
                        <span className="text-gold-primary">~{etaToPickupMin} min de ti</span>
                        <span className="text-text-secondary font-normal">•</span>
                        <span>{distToPickupKm} km</span>
                      </div>
                    </div>
                  );
                })()}

                <div className="space-y-1.5 text-xs border-t border-border-custom pt-2">
                  <p className="text-text-secondary"><span className="font-bold text-white">Recogida:</span> {pendingRequest.pickup.name}</p>
                  <p className="text-text-secondary"><span className="font-bold text-gold-primary">Destino:</span> {pendingRequest.destination.name}{pendingRequest.destination.isCustom && <span className="ml-1.5 px-1.5 py-0.5 rounded-md bg-surface text-[10px] font-bold text-text-secondary">escrito por el pasajero</span>}</p>
                  {pendingRequest.meter ? (
                    <p className="mt-1 rounded-lg bg-sky-400/10 px-2 py-1.5 text-sky-100 leading-snug">
                      <span className="font-bold">Taxímetro:</span> el destino no está en el mapa. Cobras {meterRule(pendingRequest.meter)}, medido con tu GPS desde que inicies el viaje.
                    </p>
                  ) : (
                    <p className="text-text-secondary">Distancia viaje: <span className="text-white font-semibold">{preferences.settings.units === 'mi' ? (pendingRequest.distanceKm * 0.621371).toFixed(1) + ' mi' : (pendingRequest.distanceKm ? pendingRequest.distanceKm.toFixed(1).replace('.', ',') : '—') + ' km'}</span></p>
                  )}
                </div>
              </div>

              {/* Contraoferta real al pasajero (POST /api/ride-offers) */}
              {!pendingRequest.meter && (
                <button
                  type="button"
                  onClick={() => {
                    haptics.selection();
                    setCounterInc(2);
                    setCounterFeedback(null);
                    setCounterOfferOpen(true);
                  }}
                  className="w-full py-2.5 rounded-2xl border border-[#F5C542]/45 bg-[#FFEB12]/12 text-[#FFEB12] text-xs font-extrabold flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
                >
                  <TrendingUp className="w-4 h-4" />
                  <span>Ofrecer otro precio al pasajero</span>
                </button>
              )}

              {/* Accept / Reject Buttons */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={handleRejectRequest}
                  className="py-3 bg-surface-2 hover:bg-surface border border-border-custom text-text-secondary hover:text-white rounded-xl font-bold text-xs uppercase transition"
                >
                  RECHAZAR
                </button>
                <button
                  onClick={handleAcceptRequest}
                  disabled={accepting}
                  className="py-3 bg-gold-primary hover:bg-gold-light text-background rounded-xl font-black text-xs uppercase shadow-xl shadow-gold-primary/25 transition active:scale-95 disabled:opacity-60 disabled:active:scale-100"
                >
                  {accepting ? 'ACEPTANDO…' : pendingRequest.meter ? 'ACEPTAR · TAXÍMETRO' : `ACEPTAR POR ${pendingRequest.price + pickupFee(pickupKmOf(pendingRequest))} BS`}
                </button>
              </div>
            </motion.div>
          )}

          {/* GOING TO PASSENGER */}
          {driverState === 'GOING_TO_PASSENGER' && activeTrip && (
            <motion.div
              key="going"
              initial={{ y: 100, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 100, opacity: 0 }}
              className="p-5 rounded-3xl bg-surface/95 border border-border-custom backdrop-blur-xl shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between border-b border-border-custom pb-2">
                <span className="text-xs font-bold text-gold-primary flex items-center gap-1.5">
                  {activeTrip.serviceType === 'REMOLCADA' ? (
                    <>
                      <Wrench className="w-4 h-4 text-amber-400 animate-bounce" />
                      <span>En camino al auxilio / remolcada</span>
                    </>
                  ) : (
                    <>
                      <Bike className="w-4 h-4 text-gold-primary animate-pulse" />
                      <span>En camino al pasajero</span>
                    </>
                  )}
                </span>
                <span className="text-xs text-emerald-400 font-semibold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Ruta trazada
                </span>
              </div>

              {activeTrip.meter && <TaxiMeter meter={activeTrip.meter} km={0} role="DRIVER" running={false} extra={meterExtra} />}

              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                  activeTrip.serviceType === 'REMOLCADA'
                    ? 'bg-amber-500/20 border border-amber-500/40 text-amber-400'
                    : 'bg-gold-primary/10 border border-gold-primary/30 text-gold-primary'
                }`}>
                  {activeTrip.serviceType === 'REMOLCADA' ? <Wrench className="w-5 h-5" /> : <User className="w-5 h-5" />}
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white">{activeTrip.passengerName}</h4>
                  <p className="text-xs text-text-secondary">Recogida: {activeTrip.pickup.name}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => startNav({ lat: activeTrip.pickup.lat, lng: activeTrip.pickup.lng, name: activeTrip.pickup.name || 'Pasajero', kind: 'pickup' })}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-black text-background touch-manipulation active:scale-[0.98]"
              >
                <Navigation className="h-[18px] w-[18px]" aria-hidden /> Navegar al pasajero
              </button>

              {farStartM !== null && (
                <div role="alert" className="space-y-2 rounded-2xl border border-amber-400/40 bg-amber-400/10 p-3">
                  <p className="text-sm font-bold text-amber-200">⚠️ Todavía estás lejos del pasajero ({farStartM >= 1000 ? `${(farStartM / 1000).toFixed(1).replace('.', ',')} km` : `${farStartM} m`})</p>
                  <p className="text-xs text-amber-100/80">Si inicias ahora, la app te mostrará el destino y no al pasajero. Inicia el viaje cuando ya lo tengas contigo.</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => setFarStartM(null)} className="min-h-11 rounded-xl bg-gold-primary text-sm font-black text-background active:scale-95">Aún no lo recojo</button>
                    <button type="button" onClick={() => void handleStartPassengerTrip(true)} className="min-h-11 rounded-xl border border-white/20 text-sm font-bold text-white active:scale-95">Ya lo recogí</button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => setActiveTab('MESSAGES')}
                  className="py-3 bg-surface-2 hover:bg-surface border border-gold-primary/40 text-gold-primary rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Mensaje</span>
                </button>

                <button
                  onClick={() => void handleStartPassengerTrip()}
                  className="py-3 bg-gold-primary hover:bg-gold-light text-background rounded-xl font-bold text-xs flex items-center justify-center gap-1 shadow-lg shadow-gold-primary/20 transition active:scale-95"
                >
                  <span>{activeTrip.serviceType === 'REMOLCADA' ? 'Iniciar Auxilio' : 'Iniciar Viaje'}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {confirmDriverCancel ? (
                <div role="alert" className="space-y-2 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3">
                  <p className="text-xs font-bold text-rose-200">¿Cancelar este viaje? Se avisará al pasajero y volverás a quedar libre.</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDriverCancel(false)}
                      className="min-h-10 rounded-xl border border-white/15 bg-surface-2 text-xs font-bold text-white active:scale-95"
                    >
                      Seguir en el viaje
                    </button>
                    <button
                      type="button"
                      disabled={cancellingTrip}
                      onClick={() => void handleDriverCancelTrip()}
                      className="min-h-10 rounded-xl bg-rose-500 text-xs font-black text-white active:scale-95 disabled:opacity-60"
                    >
                      {cancellingTrip ? 'Cancelando…' : 'Sí, cancelar'}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => { haptics.selection(); setConfirmDriverCancel(true); }}
                  className="w-full py-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/15 text-rose-300 text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-95"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cancelar viaje</span>
                </button>
              )}
            </motion.div>
          )}

          {/* TRIP STARTED DRIVER */}
          {driverState === 'TRIP_STARTED' && activeTrip && (
            <motion.div
              key="started"
              initial={{ y: 100, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 100, opacity: 0 }}
              className="p-5 rounded-3xl bg-surface/95 border border-border-custom backdrop-blur-xl shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between border-b border-border-custom pb-2">
                <span className="text-xs font-bold text-gold-primary flex items-center gap-1.5">
                  {activeTrip.serviceType === 'REMOLCADA' ? (
                    <>
                      <Wrench className="w-4 h-4 text-amber-400 animate-pulse" />
                      <span>Remolcada / Auxilio en curso</span>
                    </>
                  ) : (
                    <>
                      <Bike className="w-4 h-4 text-gold-primary animate-pulse" />
                      <span>Viaje en curso</span>
                    </>
                  )}
                </span>
                <span className="text-sm font-black text-gold-primary">{activeTrip.meter ? tripMeter.price : activeTrip.price} BOB</span>
              </div>

              {activeTrip.meter && <TaxiMeter meter={activeTrip.meter} km={tripMeter.km} role="DRIVER" running extra={meterExtra} />}

              <div className="p-3 rounded-2xl bg-surface-2 border border-border-custom text-xs space-y-1">
                <p className="text-text-secondary">Destino: <span className="text-white font-bold">{activeTrip.destination.name}</span></p>
                <p className="text-text-secondary">Pasajero: <span className="text-white font-semibold">{activeTrip.passengerName}</span></p>
              </div>

              {!activeTrip.meter && !activeTrip.destination.isCustom && Number.isFinite(activeTrip.destination.lat) && (
                <button
                  type="button"
                  onClick={() => startNav({ lat: activeTrip.destination.lat, lng: activeTrip.destination.lng, name: activeTrip.destination.name || 'Destino', kind: 'destination' })}
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-black text-background touch-manipulation active:scale-[0.98]"
                >
                  <Navigation className="h-[18px] w-[18px]" aria-hidden /> Navegar al destino
                </button>
              )}

              {/* ¿Apretó "Iniciar viaje" sin querer? */}
              {confirmUndo ? (
                <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-3 text-xs">
                  <p className="font-bold text-amber-200">¿Deshacer el inicio del viaje?</p>
                  <p className="mt-0.5 text-text-secondary">Vuelves a «Yendo por el pasajero»{activeTrip.meter ? ' y el taxímetro vuelve a cero' : ''}.</p>
                  <div className="mt-2 flex gap-2">
                    <button type="button" onClick={() => void handleUndoStart()} className="min-h-10 flex-1 rounded-xl bg-amber-400 font-black text-background touch-manipulation active:scale-[0.98]">Sí, deshacer</button>
                    <button type="button" onClick={() => setConfirmUndo(false)} className="min-h-10 flex-1 rounded-xl bg-white/10 font-bold touch-manipulation active:scale-[0.98]">No</button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setConfirmUndo(true)} className="min-h-10 w-full rounded-xl border border-white/15 text-xs font-bold text-text-secondary touch-manipulation active:scale-[0.98]">
                  ↩ Lo apreté sin querer: deshacer «Iniciar viaje»
                </button>
              )}

              {/* QR PAYMENT VERIFICATION CARD (IF PASSENGER SELECTED QR) */}
              {activeTrip.paymentMethod === 'QR' && (
                <div className="p-3.5 rounded-2xl bg-surface border border-gold-primary/30 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <QrCode className="w-4 h-4 text-gold-primary" />
                      Pago por QR ({activeTrip.price} BOB)
                    </span>
                    {activeTrip.paymentStatus === 'CONFIRMED' ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-bold">
                        Aprobado ✓
                      </span>
                    ) : activeTrip.paymentStatus === 'WAITING_DRIVER_CONFIRM' ? (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-bold animate-pulse">
                        ¡Pasajero ya transfirió!
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-surface-2 text-text-secondary text-[10px] font-medium">
                        Pendiente
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] text-text-secondary leading-snug">
                    {activeTrip.paymentStatus === 'CONFIRMED'
                      ? 'Confirmaste la recepción del pago en tu cuenta bancaria.'
                      : activeTrip.paymentStatus === 'WAITING_DRIVER_CONFIRM'
                      ? 'El pasajero indica que ya te envió el dinero. Verifica en tu app del banco y pulsa aprobar:'
                      : 'El pasajero escaneará tu QR al llegar. Espera su transferencia.'}
                  </p>

                  {activeTrip.paymentStatus !== 'CONFIRMED' && (
                    <button
                      onClick={handleApproveQrPayment}
                      className="w-full py-2.5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-white rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-md shadow-emerald-500/20 active:scale-95 transition"
                    >
                      <Check className="w-4 h-4 stroke-[3]" />
                      <span>Aprobar Pago QR Recibido</span>
                    </button>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => setActiveTab('MESSAGES')}
                  className="py-3 bg-surface-2 hover:bg-surface border border-gold-primary/40 text-gold-primary rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition active:scale-95"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Mensaje</span>
                </button>

                <button
                  onClick={handleFinishDriverTrip}
                  className="py-3 bg-gold-primary hover:bg-gold-light text-background rounded-xl font-bold text-xs flex items-center justify-center gap-1 shadow-lg shadow-gold-primary/20 transition active:scale-95"
                >
                  <span>{activeTrip.serviceType === 'REMOLCADA' ? 'Finalizar Auxilio' : 'Finalizar Viaje'}</span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* TUTORIAL AND QR MODALS */}
      <DriverWalletTutorialModal
        isOpen={showTutorial}
        onClose={handleCloseTutorial}
      />

      <QrTopupModal
        isOpen={showQrModal}
        onClose={() => setShowQrModal(false)}
        onSuccess={handleTopupSuccess}
      />

      {/* NEGOTIATION CHAT MODAL */}
      <NegotiationChatModal />

      {/* CONTRAOFERTA REAL AL PASAJERO (POST /api/ride-offers) */}
      <IosModal
        isOpen={counterOfferOpen && Boolean(pendingRequest)}
        onClose={() => setCounterOfferOpen(false)}
        title="Ofrecer otro precio"
      >
        {pendingRequest && (() => {
          const baseTotal = pendingRequest.price + pickupFee(pickupKmOf(pendingRequest));
          const proposed = baseTotal + counterInc;
          return (
            <div className="space-y-4 text-white">
              <p className="text-xs text-text-secondary">
                Propón un monto justo al pasajero. Le llegará al instante en su pantalla para aceptar o rechazar.
              </p>

              <div className="flex items-center justify-between rounded-2xl border border-[#F5C542]/40 bg-[#181915] px-4 py-3.5">
                <button
                  type="button"
                  onClick={() => { haptics.selection(); setCounterInc((v) => Math.max(1, v - 1)); }}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-lg font-black text-white active:scale-90"
                  aria-label="Restar Bs 1"
                >
                  −
                </button>
                <div className="text-center">
                  <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#A8A8A0]">Tu propuesta</p>
                  <p className="font-display text-3xl font-black leading-none text-[#FFEB12] tabular-nums">
                    Bs {proposed}
                  </p>
                  <p className="mt-1 text-[11px] font-semibold text-[#C8C8BE] tabular-nums">
                    Base Bs {baseTotal} (+Bs {counterInc})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => { haptics.selection(); setCounterInc((v) => Math.min(50, v + 1)); }}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-[#FFEB12] text-lg font-black text-[#090A08] active:scale-90"
                  aria-label="Sumar Bs 1"
                >
                  +
                </button>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {[1, 2, 3, 5].map((inc) => (
                  <button
                    key={inc}
                    type="button"
                    onClick={() => { haptics.selection(); setCounterInc(inc); }}
                    className={`rounded-xl border py-2 text-xs font-extrabold tabular-nums transition active:scale-95 ${
                      counterInc === inc
                        ? 'border-[#FFEB12] bg-[#FFEB12]/16 text-[#FFEB12]'
                        : 'border-white/12 bg-[#181915] text-white/80'
                    }`}
                  >
                    +Bs {inc}
                  </button>
                ))}
              </div>

              {counterFeedback && (
                <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/15 p-2.5 text-xs text-rose-200">
                  {counterFeedback}
                </p>
              )}

              <button
                type="button"
                disabled={counterBusy}
                onClick={() => void handleSendCounterOffer(counterInc)}
                className="w-full min-h-12 rounded-2xl bg-[#FFEB12] text-[#090A08] font-black text-sm shadow-lg shadow-[#FFEB12]/20 transition active:scale-[0.98] disabled:opacity-50"
              >
                {counterBusy ? 'Enviando propuesta…' : `Enviar propuesta · Bs ${proposed}`}
              </button>
            </div>
          );
        })()}
      </IosModal>
    </div>
  );
};

