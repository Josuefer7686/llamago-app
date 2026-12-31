'use client';

import { useState, useEffect, useRef } from 'react';
import { useAppStore, ServiceType } from '@/store/useAppStore';
import { apiService, MAX_RIDE_OFFER, PASSENGER_SEARCH_HEARTBEAT_MS, PENDING_RIDE_MAX_AGE_MS } from '@/services/apiService';
import { haptics } from '@/utils/haptics';
import { audio } from '@/utils/audio';
import { MapView } from '@/components/map/MapView';
import { DESTINATION_IN_PERSON, DestinationOption } from '@/services/mockData';
import { DestinationSearch } from '@/components/passenger/DestinationSearch';
import { TopDestinationsStrip } from '@/components/passenger/TopDestinationsStrip';
import { TierPicker } from '@/components/passenger/TierPicker';
import { ServicePicker } from '@/components/passenger/ServicePicker';
import { BottomSheet } from '@/components/passenger/BottomSheet';
import { SosButton } from '@/components/passenger/SosButton';
import { DriverIdentityCard, useDriverCard } from '@/components/driver/DriverIdentityCard';
import { 
  Bike, Navigation, Search, MapPin, Star, MessageSquare, X, Check, Clock, DollarSign, Shield, ChevronRight, AlertCircle,
  QrCode, Sparkles, TrendingUp, Flame, Compass, ShieldCheck, Bell, Crosshair, Plus, Coins, Magnet
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

import { TerminalView } from '@/components/terminal/TerminalView';
import { NegotiationChatModal } from '@/components/modals/NegotiationChatModal';
import { Wrench, ShoppingBag, AlertTriangle, Info, Siren, ChevronLeft, Gauge } from 'lucide-react';
import { VehicleIcon } from '@/components/ui/VehicleIcon';
import { useSurge } from '@/hooks/useSurge';
import { surgeAmount } from '@/lib/surge';
import { type TierId, estMinutes, fmtBs, getFares, maxPickupFee, meterRule, meterTariff, rideFare, tripKm } from '@/lib/fares';
import { useFares } from '@/hooks/useFares';
import { useRegion } from '@/hooks/useRegion';
import { evaluateDriverSignal } from '@/lib/gpsSpeed';
import { regionAt } from '@/lib/regions';
import { TaxiMeter } from '@/components/shared/TaxiMeter';
import { fmtKm, distanceKm } from '@/lib/delivery';
import { SurgeBanner } from '@/components/passenger/SurgeBanner';
import { MapPicker } from '@/components/passenger/MapPicker';
import { WAVES, classAllows, etaMin } from '@/lib/dispatch';
import { WaveStatus } from '@/components/passenger/WaveStatus';
import { pushEvent } from '@/services/pushClient';
import { auth } from '@/lib/firebase';
import { HomeDashboard } from '@/components/home/HomeDashboard';
import { useAutoLocation } from '@/hooks/useAutoLocation';
import { calculateDistanceMeters, formatDistance, getBearingDirectionLabel } from '@/utils/geo';
import { DriverData } from '@/services/mockData';

export const PassengerHome = () => {
  // false = inicio con buscador universal; true = pantalla del mapa para pedir taxi
  const [taxiMode, setTaxiMode] = useState(false);
  // Elegir el destino moviendo el mapa bajo un pin fijo
  const [picking, setPicking] = useState(false);
  // "Ir aquí" desde el icono de un lugar en el mapa
  const goPlaceRef = useRef<((d: DestinationOption) => void) | null>(null);
  useEffect(() => {
    const on = (e: Event) => goPlaceRef.current?.((e as CustomEvent<DestinationOption>).detail);
    window.addEventListener('llamago:go_place', on);
    return () => window.removeEventListener('llamago:go_place', on);
  }, []);
  const { 
    user,
    currentLocation, setCurrentLocation,
    destination, setDestination,
    passengerState, setPassengerState,
    assignedDriver, setAssignedDriver,
    activeTrip, setActiveTrip,
    setActiveTab, addTripToHistory, resetRide,
    preferences,
    activeTransportMode, setActiveTransportMode,
    urbanServiceType, setUrbanServiceType, rideTier, setRideTier,
    onlineDrivers, selectedDriverId, setSelectedDriverId,
    triggerMapRecenter
  } = useAppStore();

  const { locationError, requestLocation } = useAutoLocation();
  const [signalNowMs, setSignalNowMs] = useState(() => Date.now());
  const trackedDriverId = assignedDriver?.id || activeTrip?.driver?.id || selectedDriverId;
  const liveDriverSignalPin = trackedDriverId
    ? onlineDrivers.find((d) => d.id === trackedDriverId) ?? null
    : null;
  useEffect(() => {
    const active = passengerState === 'DRIVER_FOUND' || passengerState === 'TRIP_STARTED' || Boolean(selectedDriverId);
    if (!active) return;
    const t = setInterval(() => setSignalNowMs(Date.now()), 2000);
    return () => clearInterval(t);
  }, [passengerState, selectedDriverId]);
  const liveSignalInfo = liveDriverSignalPin
    ? evaluateDriverSignal(liveDriverSignalPin.lastActiveMs, signalNowMs, liveDriverSignalPin.speed || 0)
    : null;
  const signalToneClass = (level: 'live' | 'slow' | 'stale') =>
    level === 'live'
      ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-400'
      : level === 'slow'
      ? 'bg-gold-primary/12 border-gold-primary/35 text-gold-light'
      : 'bg-rose-500/12 border-rose-500/35 text-rose-300';
  const signalDotClass = (level: 'live' | 'slow' | 'stale') =>
    level === 'live' ? 'bg-emerald-400' : level === 'slow' ? 'bg-gold-primary' : 'bg-rose-400';

  const [rideOffers, setRideOffers] = useState<Record<string, {driverId: string; name: string; total: number; createdAtMs: number}>>({});
  const [offerBusy, setOfferBusy] = useState(false);
  const [offerError, setOfferError] = useState('');
  const respondOffer = async (offer: {driverId: string; createdAtMs: number}, accept: boolean) => {
    if (!activeTrip?.id || offerBusy) return;
    setOfferBusy(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const response = await fetch('/api/ride-offers', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ rideId: activeTrip.id, driverId: offer.driverId, createdAtMs: offer.createdAtMs, action: accept ? 'accept' : 'reject' }) });
      const result = await response.json();
      setOfferError(result.ok ? '' : (result.error || 'No se pudo responder.'));
    } catch { setOfferError('No se pudo conectar. Intenta nuevamente.'); }
    finally { setOfferBusy(false); }
  };
  const [rating, setRating] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [infoBubble, setInfoBubble] = useState<'MOTOCAR' | 'TAXI_AUTO' | null>(null);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<'CASH' | 'QR'>('CASH');
  const driverCard = useDriverCard(activeTrip?.driver || assignedDriver ? activeTrip?.id : null);
  const [qrPaymentSent, setQrPaymentSent] = useState(false);
  // Price Boost state (para aumentar precio mientras busca conductor)
  const [boostedPrice, setBoostedPrice] = useState<number | null>(null);
  const [boostAnimating, setBoostAnimating] = useState(false);
  const boostPushRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [boostRideId, setBoostRideId] = useState<string | null>(null);
  const [boostBasePrice, setBoostBasePrice] = useState<number | null>(null);
  const [searchTipIdx, setSearchTipIdx] = useState(0);

  const SEARCH_TIPS = [
    'Subir Bs 1 o Bs 2 ayuda a que un conductor cercano acepte más rápido en hora pico.',
    'Todos los conductores de LlamaGO tienen identidad y vehículo verificados.',
    'Cuando te acepten, podrás usar mensajes rápidos desde el chat en vivo.',
    'En LlamaGO 2027 puedes pedir Taxi, Delivery QR y Mandados en una sola app.',
  ];

  useEffect(() => {
    if (passengerState !== 'SEARCHING_DRIVER') return;
    const t = setInterval(() => setSearchTipIdx((i) => (i + 1) % SEARCH_TIPS.length), 4200);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passengerState]);

  // References to prevent infinite state re-render loops
  const activeTripRef = useRef(activeTrip);
  const assignedDriverRef = useRef(assignedDriver);
  const passengerStateRef = useRef(passengerState);

  useEffect(() => {
    activeTripRef.current = activeTrip;
    assignedDriverRef.current = assignedDriver;
    passengerStateRef.current = passengerState;
  }, [activeTrip, assignedDriver, passengerState]);

  // Default fare calculation based on service type:
  // MOTOTAXI: 10 BOB
  // MOTOCAR: 50 BOB (Carga, fletes y traslados pesados)
  // TAXI_AUTO: 35 BOB (Auto taxi cómodo)
  // REMOLCADA: 15 BOB (Auxilio mecánico / remolque con pie a taller)
  const surge = useSurge();
  const region = useRegion();
  useFares(); // tarifas que el dueño dejó en el panel
  // Multa pendiente por haber cancelado tarde: se suma al precio de este viaje (la decide y la cobra el servidor)
  // Tarifa por distancia (km de calle): precio fijo calculado hasta el destino.
  // Sin destino conocido (escrito a mano o "acordar en persona") se cobra el mínimo.
  const knownDest = destination && !destination.isCustom && destination.name !== DESTINATION_IN_PERSON.name ? destination : null;
  const estKm = tripKm(currentLocation, knownDest);
  // Precio = tarifa por km + recargo por lluvia / noche (11 pm a 6 am)
  // Santa Cruz: los autos tienen categorías (Ahorro, Normal, Rápido, Confort, Premium)
  const hasTiers = !!getFares().tiers;
  const activeTier = hasTiers && urbanServiceType === 'TAXI_AUTO' ? (rideTier && getFares().tiers![rideTier]?.enabled ? rideTier : 'STANDARD') : null;
  const getBaseFare = (st: ServiceType, t: TierId | null = st === urbanServiceType ? activeTier : null) => rideFare(st, estKm, st === 'TAXI_AUTO' ? t ?? (hasTiers ? 'STANDARD' : null) : null) + surgeAmount(st, surge);
  // Minutos hasta que llega el conductor conectado más cercano de ese tipo (y categoría)
  const etaFor = (st: ServiceType, t: TierId | null) => {
    if (!currentLocation) return null;
    let best = Infinity;
    for (const d of onlineDrivers) {
      if ((d.vehicleType || 'MOTOTAXI') !== st) continue;
      if (st === 'TAXI_AUTO' && !classAllows(d.autoClass, t)) continue;
      const dl = d.currentLocation;
      if (!dl || regionAt(dl.lat, dl.lng) !== region.id) continue;
      best = Math.min(best, distanceKm(currentLocation, dl));
    }
    return Number.isFinite(best) ? etaMin(best) : null;
  };
  const surgeExtra = surgeAmount(urbanServiceType, surge);
  // Cada ciudad tiene sus vehículos: si quedó elegido uno que aquí no existe (p. ej. motocar en Santa Cruz), vuelve a mototaxi
  useEffect(() => {
    if (urbanServiceType !== 'REMOLCADA' && !getFares().vehicles.includes(urbanServiceType as any)) setUrbanServiceType('MOTOTAXI');
    if (urbanServiceType === 'REMOLCADA' && region.id !== 'RIBERALTA') setUrbanServiceType('MOTOTAXI');
  }, [region.id, urbanServiceType, setUrbanServiceType]);
  const baseFare = getBaseFare(urbanServiceType);
  const currentOfferFare = baseFare;
  // Sin punto en el mapa → taxímetro: se cobra por los km reales del viaje (la remolcada sigue con precio fijo)
  const meterNow = !knownDest ? meterTariff(urbanServiceType, surgeExtra, activeTier) : null;

  // Oferta en vivo mientras se busca conductor: se ve al instante y los conductores
  // la reciben con un pequeño retraso (1 sola escritura tras terminar de pulsar).
  const offerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchingOffer = activeTrip?.price ?? currentOfferFare;

  useEffect(() => () => {
    if (offerTimerRef.current) clearTimeout(offerTimerRef.current);
    if (boostPushRef.current) clearTimeout(boostPushRef.current);
  }, []);

  // Oleadas de aviso: mientras nadie acepta, a los 20, 40 y 60 s se avisa a conductores cada vez más lejos
  // (el servidor decide a quién, ver lib/dispatch.ts). Solo mientras esta pantalla sigue buscando.
  useEffect(() => {
    const id = activeTrip?.id;
    if (passengerState !== 'SEARCHING_DRIVER' || !id) return;
    const created = activeTrip?.createdAtMs || Date.now();
    const timers = WAVES.slice(1).map((w, i) => {
      const at = WAVES[i].untilSec * 1000 + 1500 - (Date.now() - created);
      return at > 0 ? setTimeout(() => pushEvent('ride_wave', id), at) : null;
    });
    return () => timers.forEach((t) => t && clearTimeout(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passengerState, activeTrip?.id]);

  // Latido del pasajero mientras busca conductor: si el pasajero cierra la app por >2.5 min,
  // el pedido caduca automáticamente para que ningún conductor vaya en vano.
  // Si pasan 8 min sin conductor, se cierra automáticamente.
  useEffect(() => {
    const id = activeTrip?.id;
    if (passengerState !== 'SEARCHING_DRIVER' || !id) return;
    const created = activeTrip?.createdAtMs || Date.now();
    const beat = () => {
      if (!document.hidden) void apiService.touchRidePassenger(id);
    };
    beat();
    const iv = setInterval(beat, PASSENGER_SEARCH_HEARTBEAT_MS);
    const onVis = () => { if (!document.hidden) beat(); };
    document.addEventListener('visibilitychange', onVis);

    const leftMs = Math.max(1000, PENDING_RIDE_MAX_AGE_MS - (Date.now() - created));
    const expTimer = setTimeout(() => {
      void apiService.cancelRideRequest(id);
      resetRide();
    }, leftMs);

    return () => {
      clearInterval(iv);
      clearTimeout(expTimer);
      document.removeEventListener('visibilitychange', onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passengerState, activeTrip?.id]);

  // Destino escrito a mano: al aceptar un conductor se le envía solo por el chat.
  useEffect(() => {
    const trip = activeTrip;
    if (passengerState !== 'DRIVER_FOUND' || !trip?.id || !trip.destination?.isCustom) return;
    const key = `llamago_custom_dest_sent_${trip.id}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch {}
    apiService.sendMessage(trip.id, 'PASSENGER', `📍 Mi destino: ${trip.destination.name}`);
  }, [passengerState, activeTrip?.id, activeTrip?.destination?.isCustom, activeTrip?.destination?.name]);

  // Request GPS location on initial load or button tap
  const handleFetchLocation = () => {
    haptics.selection();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('llamago:recenter_map'));
    }
    triggerMapRecenter();
    requestLocation();
  };

  // Trigger Mototaxi / Motocar / Taxi Auto / Remolcada Booking Flow DIRECTLY
  const handleStartBooking = async () => {
    haptics.heavy();
    audio.passengerRideRequested();
    if (!currentLocation) {
      handleFetchLocation();
    }
    
    // Iniciar búsqueda directamente (Radar)
    setPassengerState('SEARCHING_DRIVER');

    const pickupLoc = currentLocation || { lat: -11.0061, lng: -66.0747, name: 'Mi Ubicación' };
    const destLoc = { lat: -11.0061, lng: -66.0747, name: 'Acordar en chat / en persona' };
    const passengerId = user?.id || 'usr-anon';
    const passengerName = user?.name || 'Pasajero LlamaGO';
    const initialPrice = getBaseFare(urbanServiceType);

    try {
      const trip = await apiService.requestRide(
        pickupLoc,
        destLoc,
        initialPrice,
        passengerId,
        passengerName,
        'CASH',
        user?.phone || '+591 70000000',
        urbanServiceType,
        (() => {
          const m = meterTariff(urbanServiceType, surgeExtra, activeTier);
          return { ...(activeTier ? { tier: activeTier } : {}), ...(m ? { meter: m, meterKm: 0, distanceKm: 0 } : { distanceKm: 0 }) };
        })()
      );
      setActiveTrip(trip);
    } catch (err) {
      console.error('Request ride error:', err);
    }
  };

  // Only real online drivers (100% real, no bots/mocks)
  const selectedDriver: DriverData | null = 
    onlineDrivers.find((d) => d.id === selectedDriverId) || null;


  // Destination search handlers
  const handlePickDestination = (dest: DestinationOption) => {
    haptics.impact();
    setDestination({ lat: dest.lat, lng: dest.lng, name: dest.name, address: dest.address, isCustom: dest.custom === true });
  };

  const handleClearDestination = () => {
    setDestination(null);
    if (passengerState === 'CONFIRMING') setPassengerState('IDLE');
  };

  const handleGoToDestination = () => {
    if (!destination) return;
    if (destination.name === DESTINATION_IN_PERSON.name) {
      handleStartBooking();
      return;
    }
        setPassengerState('CONFIRMING');
  };

  const handleChangeDestination = () => {
    haptics.selection();
    setPassengerState('IDLE');
  };

  // Listen to real-time updates for active trip (No infinite loop)
  useEffect(() => {
    const tripId = activeTrip?.id;
    if (!tripId) return;

    const unsubscribe = apiService.subscribeToRide(tripId, (rideData) => {
      if (!rideData) return;
      setRideOffers(rideData.status === 'SEARCHING_DRIVER' ? (rideData.driverOffers || {}) : {});

      if (rideData.status === 'NEGOTIATING') {
        const driverInfo = {
          id: rideData.driverId,
          name: rideData.driverName || 'Mototaxista LlamaGO',
          phone: rideData.driverPhone || '+591 70000000',
          rating: typeof rideData.driverRating === 'number' ? rideData.driverRating : null,
          trips: typeof rideData.driver?.trips === 'number' ? rideData.driver.trips : 0,
          avatar: rideData.driver?.avatar || '',
          motorcycle: rideData.motorcycle || 'Honda Wave 110',
          plate: rideData.plate || 'RBT-100',
          currentLocation: rideData.pickup || currentLocation || { lat: -11.0061, lng: -66.0747 },
        };
        if (assignedDriverRef.current?.id !== driverInfo.id) {
          setAssignedDriver(driverInfo);
        }
        if (passengerStateRef.current !== 'NEGOTIATING') {
          haptics.heavy();
          audio.passengerDriverFound();
          setPassengerState('NEGOTIATING');
        }
        setActiveTrip({
          ...(activeTripRef.current || {}),
          ...rideData,
          driver: driverInfo,
        });
      } else if (rideData.driverId && rideData.status === 'GOING_TO_PASSENGER') {
        const driverInfo = {
          id: rideData.driverId,
          name: rideData.driverName || 'Mototaxista LlamaGO',
          phone: rideData.driverPhone || '+591 70000000',
          rating: typeof rideData.driverRating === 'number' ? rideData.driverRating : null,
          trips: typeof rideData.driver?.trips === 'number' ? rideData.driver.trips : 0,
          avatar: rideData.driver?.avatar || '',
          motorcycle: rideData.motorcycle || 'Honda Wave 110',
          plate: rideData.plate || 'RBT-100',
          currentLocation: rideData.pickup || currentLocation || { lat: -11.0061, lng: -66.0747 },
        };
        if (assignedDriverRef.current?.id !== driverInfo.id) {
          setAssignedDriver(driverInfo);
        }
        if (passengerStateRef.current !== 'DRIVER_FOUND') {
          haptics.success();
          audio.passengerDriverFound();
          setPassengerState('DRIVER_FOUND');
        }
        setActiveTrip({
          ...(activeTripRef.current || {}),
          ...rideData,
          driver: driverInfo,
        });
      } else if (rideData.status === 'SEARCHING_DRIVER') {
        if (passengerStateRef.current !== 'SEARCHING_DRIVER') {
          setPassengerState('SEARCHING_DRIVER');
        }
      } else if (rideData.status === 'TRIP_STARTED') {
        if (passengerStateRef.current !== 'TRIP_STARTED') {
          setPassengerState('TRIP_STARTED');
        }
        setActiveTrip({
          ...(activeTripRef.current || {}),
          ...rideData,
        });
      } else if (rideData.status === 'COMPLETED') {
        if (passengerStateRef.current !== 'TRIP_COMPLETED') {
          setPassengerState('TRIP_COMPLETED');
        }
        setActiveTrip({
          ...(activeTripRef.current || {}),
          ...rideData,
        });
      } else if (rideData.status === 'CANCELLED') {
        haptics.notification();
        resetRide();
      }
    });

    return () => unsubscribe();
  }, [activeTrip?.id, setActiveTrip, setAssignedDriver, setPassengerState, resetRide, currentLocation]);

  // Confirm Mototaxi
  const handleConfirmBooking = async () => {
    haptics.notification();
    setPassengerState('SEARCHING_DRIVER');

    const pickupLoc = currentLocation || { lat: -11.0061, lng: -66.0747, name: 'Mi Ubicación' };
    const destLoc = destination || { lat: -11.0061, lng: -66.0747, name: 'Acordar en chat / en persona' };
    const passengerId = user?.id || 'usr-anon';
    const passengerName = user?.name || 'Pasajero LlamaGO';
    const finalFare = currentOfferFare;

    try {
      const trip = await apiService.requestRide(
        pickupLoc, 
        destLoc, 
        finalFare, 
        passengerId, 
        passengerName,
        selectedPaymentMethod,
        user?.phone || '+591 70000000',
        urbanServiceType,
        { ...(activeTier ? { tier: activeTier } : {}), ...(meterNow ? { meter: meterNow, meterKm: 0, distanceKm: 0 } : { distanceKm: estKm ?? 0 }) }
      );
      setActiveTrip(trip);
    } catch (err) {
      console.error('Request ride error:', err);
    }
  };

  // Passenger notifies driver that QR was transferred
  const handleNotifyQrPaid = async () => {
    haptics.success();
    audio.passengerRideRequested();
    setQrPaymentSent(true);
    if (activeTrip?.id) {
      await apiService.submitRideQrPayment(activeTrip.id);
      setActiveTrip({
        ...activeTrip,
        paymentStatus: 'WAITING_DRIVER_CONFIRM',
      });
    }
  };

  // Cancel active ride (passenger only cancels/exits; driver controls start/finish)
  const [cancelWarn, setCancelWarn] = useState(false);
  const handleCancelActiveRide = async () => {
    setCancelWarn(false);
    haptics.notification();
    if (offerTimerRef.current) clearTimeout(offerTimerRef.current);
    const tripId = activeTrip?.id;
    // Si ya había conductor, el chat queda en el historial de mensajes (solo lectura).
    if (activeTrip && assignedDriver) {
      addTripToHistory({
        id: activeTrip.id,
        date: 'Hoy',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        pickup: currentLocation?.name || 'Mi Ubicación',
        destination: destination?.name || 'Destino',
        price: activeTrip.price,
        driverName: assignedDriver.name,
        driverRating: 5,
        motorcycle: assignedDriver.motorcycle,
        status: 'CANCELLED',
        group: 'TODAY',
      });
    }
    resetRide();
    if (tripId) {
      try {
        await apiService.cancelRideRequest(tripId);
      } catch (err) {
        console.error('Error cancelling ride:', err);
      }
    }
  };

  const handleFinishTrip = async (skipRating = false) => {
    haptics.success();
    audio.passengerTripFinished();
    const effectiveDriverId = assignedDriver?.id || activeTrip?.driver?.id || (activeTrip as any)?.driverId || '';
    const ratingToSend = skipRating ? 0 : rating;

    if (activeTrip?.id) {
      await apiService.submitPassengerRating(activeTrip.id, {
        driverId: effectiveDriverId,
        rating: ratingToSend,
        comment: !skipRating && reviewText.trim() ? reviewText.trim() : undefined,
        passengerName: user?.name || 'Pasajero',
      });
    }

    if (activeTrip && assignedDriver) {
      addTripToHistory({
        id: activeTrip.id,
        date: 'Hoy',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        pickup: currentLocation?.name || 'Mi Ubicación',
        destination: destination?.name || 'Destino',
        price: activeTrip.price,
        driverName: assignedDriver.name,
        driverRating: ratingToSend > 0 ? ratingToSend : 5,
        motorcycle: assignedDriver.motorcycle,
        status: 'COMPLETED',
        group: 'TODAY',
      });
    }

    resetRide();
  };

  // Precio mostrado mientras busca: lo que manda el servidor o el toque optimista (el mayor).
  // Se reinicia solo al cambiar de pedido, sin necesidad de un efecto.
  const liveBoost = activeTrip?.id && boostRideId === activeTrip.id ? boostedPrice : null;
  const boostPriceShown = Math.max(searchingOffer, liveBoost ?? 0);
  // Precio original del pedido (antes del primer +1), para mostrar "Ya ofreces +X BOB"
  const boostFrom = activeTrip?.id && boostRideId === activeTrip.id && boostBasePrice != null
    ? boostBasePrice
    : searchingOffer;
  const boostExtra = Math.max(0, boostPriceShown - boostFrom);

  // Price Boost: aumentar precio (+1, +2 o +5 BOB) mientras busca conductor
  const handleBoostPrice = async (delta = 1) => {
    if (!activeTrip?.id || boostAnimating) return;
    if (boostPriceShown >= MAX_RIDE_OFFER) return;
    const newPrice = Math.min(MAX_RIDE_OFFER, boostPriceShown + delta);
    if (newPrice === boostPriceShown) return;

    if (boostRideId !== activeTrip.id) {
      setBoostRideId(activeTrip.id);
      setBoostBasePrice(searchingOffer);
    }
    setBoostAnimating(true);
    setBoostedPrice(newPrice);

    // Sonido de moneda + háptico
    audio.coinChing();
    haptics.impact();

    // Actualizar en Firestore (los conductores lo ven en vivo)
    const ok = await apiService.updateRideOffer(activeTrip.id, newPrice);
    if (!ok) {
      // Ya lo aceptaron o el pedido se cerró: volvemos al precio real
      setBoostedPrice(null);
      setBoostAnimating(false);
      return;
    }

    // Aviso al celular de los conductores. Se agrupa (1.2 s) para que pulsar
    // varias veces seguidas no mande una notificación por cada toque.
    if (boostPushRef.current) clearTimeout(boostPushRef.current);
    const rideId = activeTrip.id;
    boostPushRef.current = setTimeout(() => pushEvent('ride_boost', rideId), 1200);

    setTimeout(() => setBoostAnimating(false), 150);
  };

  const isIdle =
    passengerState === 'IDLE' || passengerState === 'LOCATION_READY' || passengerState === 'LOCATION_LOADING';
  const showHome = isIdle && !taxiMode && !destination;
  const isPlanning = isIdle || passengerState === 'CONFIRMING';

  const gpsButton = (
    <button
      onClick={handleFetchLocation}
      className="pointer-events-auto w-14 h-14 rounded-full bg-background/90 border border-white/20 text-white shadow-[0_8px_24px_-6px_rgba(0,0,0,0.8)] flex items-center justify-center transition active:scale-90"
      title="Centrar en mi ubicación"
      aria-label="Centrar en mi ubicación"
    >
      <Crosshair className="w-6 h-6" />
    </button>
  );

  useEffect(() => {
    goPlaceRef.current = (d) => {
      const st = useAppStore.getState().passengerState;
      if (!['IDLE', 'LOCATION_READY', 'LOCATION_LOADING', 'CONFIRMING'].includes(st)) return;
      setPicking(false);
      setTaxiMode(true);
      handlePickDestination(d);
      setPassengerState('CONFIRMING');
    };
  });

  const [featuredDriverIds, setFeaturedDriverIds] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    fetch('/api/driver/top-weekly')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d?.ok && Array.isArray(d.featuredIds)) {
          setFeaturedDriverIds(d.featuredIds);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const isFeaturedDriver = Boolean(activeTrip?.driver?.id && featuredDriverIds.includes(activeTrip.driver.id));

  const isTerminalMode = activeTransportMode === 'TERMINAL_INTERPROVINCIAL';

  if (isTerminalMode) {
    return (
      <div className="w-full h-full relative flex flex-col justify-between overflow-hidden bg-background">
        {/* Mode Switcher Bar at top of Terminal */}
        <div className="relative z-20 pt-safe px-4 pt-3 pointer-events-auto max-w-sm mx-auto w-full">
          <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-surface/90 border border-gold-primary/40 backdrop-blur-md shadow-xl text-xs font-black">
            <button
              onClick={() => {
                haptics.selection();
                setTaxiMode(true);
                setActiveTransportMode('URBAN_MOTOTAXI');
              }}
              className="py-2.5 rounded-xl transition flex items-center justify-center gap-1.5 text-text-secondary hover:text-white"
            >
              <Bike className="w-4 h-4 text-gold-primary" />
              <span>Mototaxi Urbana</span>
            </button>

            <button
              onClick={() => {
                haptics.selection();
                setActiveTransportMode('TERMINAL_INTERPROVINCIAL');
              }}
              className="py-2.5 rounded-xl transition flex items-center justify-center gap-1.5 bg-gold-primary text-background shadow-md shadow-gold-primary/20"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Mandados</span>
            </button>
          </div>
        </div>

        <div className="flex-1 w-full overflow-hidden">
          <TerminalView />
        </div>
      </div>
    );
  }

  const startPick = () => {
    haptics.selection();
    setTaxiMode(true);
    if (destination) handleClearDestination();
    setPicking(true);
  };
  const confirmPick = (d: DestinationOption) => {
    setPicking(false);
    handlePickDestination(d);
    setPassengerState('CONFIRMING');
  };
  const isPicking = picking && isIdle;

  if (showHome) {
    return (
      <div className="h-full w-full">
        <HomeDashboard
          onTerminal={() => setActiveTransportMode('TERMINAL_INTERPROVINCIAL')}
          onPickOnMap={startPick}
          onTaxi={(dest) => {
            setTaxiMode(true);
            if (dest) {
              handlePickDestination(dest);
              if (dest.name === DESTINATION_IN_PERSON.name) handleStartBooking();
              else { setPassengerState('CONFIRMING'); }
            }
          }}
        />
      </div>
    );
  }

  return (
    <div className="w-full h-full relative flex flex-col justify-between overflow-hidden">

      {/* Aviso antes de cancelar con conductor asignado */}
      {cancelWarn && (
        <div className="absolute inset-0 z-[3000] flex items-end justify-center bg-black/60 p-4 pb-safe backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-labelledby="cancel-warn-title">
          <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-surface p-5 shadow-2xl">
            <h3 id="cancel-warn-title" className="font-display text-lg font-extrabold text-white">
              {passengerState === 'TRIP_STARTED' ? '¿Salir del viaje ahora?' : '¿Cancelar el viaje?'}
            </h3>
            <p className="mt-2 text-sm leading-snug text-text-secondary">
              {passengerState === 'TRIP_STARTED'
                ? 'El conductor ya te llevaba. Si lo dejas ahora, perdió su tiempo y su gasolina.'
                : 'El conductor ya salió a buscarte: está gastando su tiempo, su gasolina y el desgaste de su vehículo. Si cancelas, se queda sin ganar nada por ese tramo.'}
              {' '}Cancela solo si de verdad no lo necesitas.
            </p>
            <div className="mt-4 grid gap-2">
              <button onClick={() => { haptics.selection(); setCancelWarn(false); }} className="min-h-12 rounded-2xl bg-gold-primary font-bold text-background transition active:scale-95">
                Seguir con mi viaje
              </button>
              <button onClick={() => void handleCancelActiveRide()} className="min-h-12 rounded-2xl border border-rose-500/30 bg-rose-500/10 font-bold text-rose-300 transition active:scale-95">
                Sí, cancelar
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Background Leaflet Map */}
      <div className="absolute inset-0 z-0">
        <MapView />
      </div>

      {/* Top: marca, notificaciones y buscador de destino */}
      <div className="relative z-30 px-4 pt-[max(1rem,env(safe-area-inset-top))] pointer-events-none space-y-3 max-w-[430px] mx-auto w-full">
        <div className="flex items-center justify-between gap-3 pointer-events-auto">
          {isIdle && (
            <button type="button" aria-label="Volver al inicio" onClick={() => { haptics.selection(); if (isPicking) { setPicking(false); return; } handleClearDestination(); setTaxiMode(false); }} className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/15 bg-[#121310]/85 backdrop-blur-xl text-white touch-manipulation active:scale-95 transition">
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}
          <div className="flex items-center gap-2 min-w-0 py-1.5 px-3 rounded-full border border-white/12 bg-[#121310]/85 backdrop-blur-xl shadow-lg">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.png" alt="LlamaGO" className="h-7 w-7 rounded-lg object-cover" />
            <span className="font-display text-[15px] font-black tracking-[-0.03em]">
              <span className="text-[#FFEB12]">LLAMA</span>
              <span className="text-white">GO</span>
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => {
                haptics.selection();
                setActiveTransportMode('TERMINAL_INTERPROVINCIAL');
              }}
              aria-label="Mandados y compras"
              title="Mandados y compras"
              className="w-10 h-10 rounded-full bg-[#121310]/85 border border-white/15 backdrop-blur-xl flex items-center justify-center text-[#FFEB12] active:scale-95 transition"
            >
              <ShoppingBag className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                haptics.selection();
                setActiveTab('MESSAGES');
              }}
              aria-label="Notificaciones y mensajes"
              className="w-10 h-10 rounded-full bg-[#121310]/85 border border-white/15 backdrop-blur-xl flex items-center justify-center text-white active:scale-95 transition"
            >
              <Bell className="w-4 h-4" />
            </button>
          </div>
        </div>

        {isPlanning && !isPicking && (
          <div className="space-y-2">
            <DestinationSearch
              selected={destination}
              onSelect={handlePickDestination}
              onClear={handleClearDestination}
              onGo={handleGoToDestination}
              onPickOnMap={startPick}
            />
            {!destination && (
              <TopDestinationsStrip
                onSelect={(p) => {
                  handlePickDestination({
                    id: `top-${p.name}`,
                    name: p.name,
                    lat: p.lat,
                    lng: p.lng,
                    address: p.address || p.name,
                    custom: p.isCustom,
                  });
                  setPassengerState('CONFIRMING');
                }}
              />
            )}
          </div>
        )}

        {locationError && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="p-3 rounded-xl bg-surface-2 border border-gold-primary/30 text-sm text-gold-light flex items-center gap-2 pointer-events-auto"
          >
            <AlertCircle className="w-4 h-4 text-gold-primary shrink-0" />
            <span>{locationError}</span>
          </motion.div>
        )}
      </div>

      {/* Botón de recentrar (fuera del panel solo cuando no hay panel arrastrable) */}
      {isPicking && <MapPicker onConfirm={confirmPick} onCancel={() => setPicking(false)} />}

      {passengerState !== 'CONFIRMING' && !isPicking && (
        <div className="relative z-20 px-4 w-full max-w-[430px] mx-auto flex justify-end pointer-events-none mb-3 mt-auto">
          <div className="pointer-events-auto">{gpsButton}</div>
        </div>
      )}

      {/* Bottom Sheet Panels */}
      <div className="relative z-10 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] w-full max-w-[430px] mx-auto pointer-events-none">
        <AnimatePresence mode="wait">
          {/* STATE 2: CONFIRMING (destino elegido en el buscador) */}
          {passengerState === 'CONFIRMING' && destination && (
            <BottomSheet
              key="confirming"
              floating={gpsButton}
              title={
                <span className="flex items-center gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold text-text-secondary">Vas a</span>
                    <span className="block font-display text-lg font-extrabold text-white leading-tight truncate">{destination.name}</span>
                  </span>
                  <span className="shrink-0 font-display text-lg font-extrabold text-gold-primary tabular-nums">{meterNow ? 'desde ' : ''}Bs {currentOfferFare}</span>
                </span>
              }
              footer={
                <>
                  <button
                    onClick={handleConfirmBooking}
                    className="w-full h-14 rounded-2xl bg-gold-primary text-background font-black text-base flex items-center justify-center gap-2.5 shadow-[0_10px_24px_-8px_rgba(252,234,13,0.55)] transition active:scale-[0.98]"
                  >
                    <Check className="w-5 h-5 stroke-[3]" />
                    <span>Confirmar y pedir</span>
                  </button>
                  <button
                    onClick={handleChangeDestination}
                    className="w-full min-h-11 text-sm font-semibold text-text-secondary active:text-white transition-colors"
                  >
                    Cambiar destino
                  </button>
                </>
              }
            >
              {destination.address && (
                <p className="text-sm text-text-secondary flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-gold-primary shrink-0" />
                  <span className="truncate">{destination.address}</span>
                </p>
              )}

              {hasTiers ? (
                <TierPicker
                  value={{ service: urbanServiceType, tier: activeTier }}
                  onChange={(c) => { setUrbanServiceType(c.service); setRideTier(c.tier); }}
                  getFare={(sv, t) => getBaseFare(sv, t)}
                  eta={etaFor}
                />
              ) : (
                <ServicePicker
                  value={urbanServiceType}
                  onChange={(s) => { setUrbanServiceType(s); }}
                  getFare={getBaseFare}
                />
              )}

              <SurgeBanner surge={surge} extra={surgeExtra} />

              {meterNow ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-gold-primary/40 bg-gold-primary/[0.07] px-4 py-3">
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-sm font-bold text-white"><Gauge className="h-4 w-4 text-gold-primary" aria-hidden /> Taxímetro · km = Bs</span>
                      <span className="block text-xs text-text-secondary">{meterRule(meterNow)}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-[11px] font-semibold text-text-secondary">desde</span>
                      <span className="block font-display text-2xl font-extrabold leading-none tabular-nums text-gold-primary">Bs {currentOfferFare}</span>
                    </span>
                  </div>
                  <p className="flex items-start gap-2 rounded-2xl bg-sky-400/10 px-3 py-2.5 text-xs leading-snug text-sky-100">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" aria-hidden />
                    <span>Tu destino no tiene punto en el mapa, así que se cobra por los <b>km reales del viaje</b>, como un taxímetro. Tú y el conductor verán el contador en vivo y pagas lo que marque al llegar.</span>
                  </p>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-surface-2 px-4 py-3">
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-white">Precio fijo</span>
                    <span className="block text-xs text-text-secondary">
                      {urbanServiceType === 'REMOLCADA' ? 'Auxilio mecánico' : estKm != null ? `Viaje de ${fmtKm(estKm)}${getFares().mode === 'MIN' ? ` · ~${Math.max(1, Math.round(estMinutes(estKm)))} min` : ''} · no cambia` : 'Precio del servicio'}
                    </span>
                    {surgeExtra > 0 && (surge.raining || surge.night) && (
                      <span className="mt-0.5 block text-[11px] font-semibold text-sky-300">
                        Incluye Bs {surgeExtra} por {surge.raining && surge.night ? 'lluvia y noche' : surge.raining ? 'lluvia' : 'noche'}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 font-display text-2xl font-extrabold tabular-nums text-gold-primary">Bs {currentOfferFare}</span>
                </div>
              )}

              {urbanServiceType !== 'REMOLCADA' && maxPickupFee() > 0 && (
                <p className="px-1 text-[11px] leading-snug text-text-secondary">
                  Si el conductor viene de lejos a buscarte, puede sumar hasta <b className="text-white">{fmtBs(maxPickupFee())}</b>. Lo ves antes de que acepte y va completo para él.
                </p>
              )}

              {urbanServiceType === 'REMOLCADA' && (
                <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-sm flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <p className="text-xs leading-snug">
                    <span className="block font-bold text-white">Servicio de Auxilio Mecánico</span>
                    Un mototaxista vendrá a tu ubicación y remolcará tu moto con el pie hasta tu casa o taller.
                  </p>
                </div>
              )}

              {region.id === 'RIBERALTA' && (urbanServiceType === 'MOTOTAXI' || urbanServiceType === 'REMOLCADA') && (
                <button
                  onClick={() => {
                    haptics.selection();
                                        setUrbanServiceType(urbanServiceType === 'REMOLCADA' ? 'MOTOTAXI' : 'REMOLCADA');
                  }}
                  className="w-full min-h-12 rounded-2xl bg-rose-500/15 border border-rose-500/50 text-rose-300 text-sm font-black flex items-center justify-center gap-2 active:scale-[0.98] transition"
                >
                  <Siren className="w-4 h-4" />
                  <span>{urbanServiceType === 'REMOLCADA' ? 'Volver a pedir un viaje' : 'SOS · ¿Moto varada? Pedir auxilio'}</span>
                </button>
              )}
            </BottomSheet>
          )}

          {/* STATE 4: SEARCHING DRIVER (Compacto y centrado en el medio de la pantalla) */}
          {passengerState === 'SEARCHING_DRIVER' && (
            <motion.div
              key="searching"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 px-4 pb-20 pt-16 backdrop-blur-[2px] pointer-events-auto"
            >
              <motion.div
                initial={{ scale: 0.94, opacity: 0, y: 12 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.94, opacity: 0, y: 12 }}
                className="w-full max-w-[360px] rounded-[26px] border border-[#F5C542]/35 bg-[#0C0D0A]/[0.96] p-4 shadow-[0_24px_60px_rgba(0,0,0,0.85)] backdrop-blur-2xl text-center space-y-3 max-h-[calc(100dvh-10rem)] overflow-y-auto no-scrollbar"
              >
                {/* Fila compacta: spinner + precio + título */}
                <div className="flex items-center gap-3 text-left">
                  <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#F5C542]/40 bg-[#141511]">
                    <div className="relative h-6 w-6" aria-label="Buscando">
                      {Array.from({ length: 12 }).map((_, i) => (
                        <span
                          key={i}
                          className="absolute left-1/2 top-0 -ml-[1px] h-[6px] w-[2px] origin-[50%_12px] rounded-full bg-[#FFEB12]"
                          style={{
                            transform: `rotate(${i * 30}deg)`,
                            opacity: 0.18 + (i / 12) * 0.82,
                            animation: `ny-spin-fade 0.9s linear ${-(1 - i / 12) * 0.9}s infinite`,
                          }}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-[15.5px] font-black leading-tight text-white">
                      {urbanServiceType === 'REMOLCADA'
                        ? 'Buscando auxilio…'
                        : urbanServiceType === 'MOTOCAR'
                        ? 'Buscando motocar…'
                        : urbanServiceType === 'TAXI_AUTO'
                        ? 'Buscando taxi auto…'
                        : 'Buscando conductor…'}
                    </h3>
                    {activeTrip?.destination?.name && activeTrip.destination.name !== DESTINATION_IN_PERSON.name && (
                      <p className="mt-0.5 flex items-center gap-1 text-[11.5px] font-semibold text-[#A8A8A0]">
                        <MapPin className="h-3 w-3 shrink-0 text-[#FFEB12]" />
                        <span className="truncate">{activeTrip.destination.name}</span>
                      </p>
                    )}
                  </div>
                  <motion.p
                    key={boostPriceShown}
                    initial={{ scale: 0.85 }}
                    animate={{ scale: 1 }}
                    className="shrink-0 font-display text-[24px] font-black leading-none tabular-nums text-[#FFEB12]"
                  >
                    {activeTrip?.meter && <span className="block text-[9px] font-bold text-[#A8A8A0]">desde</span>}
                    Bs {boostPriceShown}
                  </motion.p>
                </div>

                {/* Estado de oleadas compacto */}
                <div><WaveStatus createdAtMs={activeTrip?.createdAtMs} /></div>

                {/* Consejo breve en 1 bloque compacto */}
                <div className="rounded-xl border border-white/10 bg-[#141511] px-3 py-2 text-left">
                  <AnimatePresence mode="wait">
                    <motion.p
                      key={searchTipIdx}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.2 }}
                      className="text-[11px] leading-snug text-[#D2D2C8]"
                    >
                      <span className="font-extrabold text-[#FFEB12]">Tip: </span>
                      {SEARCH_TIPS[searchTipIdx]}
                    </motion.p>
                  </AnimatePresence>
                </div>

                {/* Contraofertas reales de conductores */}
                {Object.values(rideOffers).map((offer) => (
                  <div key={offer.driverId} className="rounded-2xl border border-[#FFEB12]/45 bg-[#1B1910] p-3 text-center">
                    <p className="text-xs font-extrabold text-white">
                      {offer.name} ofrece llevarte por <span className="text-[#FFEB12]">{fmtBs(offer.total)}</span>
                    </p>
                    <div className="mt-2 flex gap-2">
                      <button disabled={offerBusy} onClick={() => respondOffer(offer, false)} className="flex-1 rounded-xl border border-white/12 bg-white/5 py-2 text-xs font-bold text-white/85">Rechazar</button>
                      <button disabled={offerBusy} onClick={() => respondOffer(offer, true)} className="flex-1 rounded-xl bg-[#FFEB12] py-2 text-xs font-extrabold text-[#090A08]">Aceptar</button>
                    </div>
                  </div>
                ))}
                {offerError && <p role="alert" className="text-xs text-rose-300">{offerError}</p>}

                {/* Subir precio rápido */}
                <div className="space-y-1.5">
                  <div className="grid grid-cols-3 gap-2">
                    {[1, 2, 5].map((inc) => (
                      <motion.button
                        key={inc}
                        type="button"
                        onClick={() => void handleBoostPrice(inc)}
                        disabled={boostAnimating || boostPriceShown >= MAX_RIDE_OFFER}
                        whileTap={{ scale: 0.94 }}
                        className="flex h-10 items-center justify-center gap-1 rounded-xl border border-[#F5C542]/45 bg-[#FFEB12]/14 text-[12.5px] font-black text-[#FFEB12] tabular-nums disabled:opacity-45 touch-manipulation"
                      >
                        <TrendingUp className="w-3.5 h-3.5" aria-hidden />
                        <span>+Bs {inc}</span>
                      </motion.button>
                    ))}
                  </div>
                  {boostExtra > 0 && (
                    <p className="text-[11px] font-semibold text-[#FFEB12]">
                      +{boostExtra} Bs añadidos · visible para los conductores
                    </p>
                  )}
                </div>

                <button
                  onClick={() => {
                    haptics.selection();
                    if (offerTimerRef.current) clearTimeout(offerTimerRef.current);
                    const tripId = activeTrip?.id;
                    setActiveTrip(null);
                    setPassengerState('IDLE');
                    if (tripId) {
                      apiService.cancelRideRequest(tripId);
                    }
                  }}
                  className="w-full h-10 rounded-xl border border-white/12 bg-white/[0.05] text-xs font-bold text-[#C8C8BE] hover:text-white transition active:scale-95"
                >
                  Cancelar solicitud
                </button>
              </motion.div>
            </motion.div>
          )}

          {/* STATE 5: DRIVER FOUND */}
          {passengerState === 'DRIVER_FOUND' && assignedDriver && (
            <motion.div
              key="driver_found"
              initial={{ y: 100, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 100, opacity: 0 }}
              className="p-5 rounded-3xl bg-surface/95 border border-border-custom backdrop-blur-xl shadow-2xl space-y-4 max-h-[calc(100dvh-16rem)] overflow-y-auto overscroll-contain no-scrollbar pointer-events-auto"
            >
              <div className="flex items-center justify-between border-b border-border-custom pb-3">
                <span className="text-xs font-bold text-gold-primary flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-gold-primary animate-ping" />
                  {activeTrip?.serviceType === 'REMOLCADA' 
                    ? '¡Auxilio en camino!' 
                    : activeTrip?.serviceType === 'MOTOCAR' || assignedDriver.vehicleType === 'MOTOCAR'
                    ? '¡Motocar encontrado!' 
                    : activeTrip?.serviceType === 'TAXI_AUTO' || assignedDriver.vehicleType === 'TAXI_AUTO'
                    ? '¡Taxi auto encontrado!'
                    : '¡Mototaxi encontrado!'}
                </span>
                <span className="text-xs font-semibold text-text-secondary">Llega en ~2 min</span>
              </div>

              {/* Insignia Conductor Destacado (Top 3 de la semana) */}
              {isFeaturedDriver && (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-gold-primary/50 bg-gold-primary/15 px-3 py-1 text-[11px] font-extrabold text-gold-primary">
                  <Star className="h-3.5 w-3.5 fill-gold-primary text-gold-primary" />
                  <span>Conductor Destacado de la Semana</span>
                </div>
              )}

              {/* Tarjeta verificada: foto del vehículo, rostro y nombre completo */}
              {driverCard?.verified ? (
                <DriverIdentityCard card={driverCard} rating={assignedDriver.rating} trips={assignedDriver.trips} />
              ) : (
                <>
              <div className="flex items-center gap-3.5">
                {assignedDriver.avatar ? (
                  <img
                    src={assignedDriver.avatar}
                    alt={assignedDriver.name}
                    className="w-14 h-14 rounded-full object-cover border-2 border-[#FFEB12]/50 shadow-md"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-gradient-to-br from-[#2B2410] to-[#141511] border-2 border-[#FFEB12]/45 flex items-center justify-center text-[#FFEB12] font-black text-lg">
                    {assignedDriver.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || 'LG'}
                  </div>
                )}
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-white">{assignedDriver.name}</h4>
                    <div className="flex items-center gap-1 text-gold-primary text-xs font-bold">
                      <Star className="w-3.5 h-3.5 fill-gold-primary" />
                      <span>{assignedDriver.rating ? Number(assignedDriver.rating).toFixed(1) : 'Nuevo ✨'}</span>
                    </div>
                  </div>
                  <p className="text-xs text-text-secondary mt-0.5">{assignedDriver.trips} viajes completados</p>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="px-2 py-0.5 rounded-md bg-surface-2 text-[10px] font-semibold text-white flex items-center gap-1.5">
                      <VehicleIcon type={assignedDriver.vehicleType || 'MOTOTAXI'} className="w-3.5 h-3.5 text-gold-primary" />
                      <span>{assignedDriver.vehicleType === 'MOTOCAR' ? 'Motocar' : assignedDriver.vehicleType === 'TAXI_AUTO' ? 'Taxi Auto' : 'Moto'}</span>
                      {assignedDriver.motorcycle ? ` • ${assignedDriver.motorcycle}` : ''}
                    </span>
                    {assignedDriver.plate && (
                      <span className="px-2 py-0.5 rounded-md bg-gold-primary/20 text-[10px] font-bold text-gold-primary border border-gold-primary/30">
                        {assignedDriver.plate}
                      </span>
                    )}
                  </div>
                </div>
              </div>

                </>
              )}

              {liveSignalInfo && (
                <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-bold tabular-nums ${signalToneClass(liveSignalInfo.level)}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${signalDotClass(liveSignalInfo.level)}`} />
                  <span>{liveSignalInfo.label}</span>
                </div>
              )}

              {/* Driver En Route Status Notice */}
              <div className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs ${
                activeTrip?.serviceType === 'REMOLCADA'
                  ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                  : 'bg-gold-primary/10 border-gold-primary/20 text-gold-primary'
              }`}>
                <VehicleIcon 
                  type={activeTrip?.serviceType || 'MOTOTAXI'} 
                  className={`w-4 h-4 shrink-0 animate-bounce ${activeTrip?.serviceType === 'REMOLCADA' ? 'text-amber-400' : 'text-gold-primary'}`} 
                />
                <span className="font-medium text-[11px] leading-tight">
                  {activeTrip?.serviceType === 'REMOLCADA'
                    ? 'El mototaxista va en camino para auxiliarte y remolcar tu moto. El conductor iniciará el auxilio.'
                    : activeTrip?.serviceType === 'MOTOCAR'
                    ? 'El motocar va en camino a tu ubicación para tu carga o flete. El conductor iniciará el viaje.'
                    : activeTrip?.serviceType === 'TAXI_AUTO'
                    ? 'El taxi auto va en camino a recogerte. El conductor iniciará el viaje.'
                    : 'El conductor va en camino a recogerte. El conductor iniciará el viaje.'}
                </span>
              </div>

              {/* Action Buttons: Chat & Cancel (Passenger can only chat or cancel; driver starts the ride) */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  onClick={() => setActiveTab('MESSAGES')}
                  className="py-3 bg-surface-2 hover:bg-surface border border-gold-primary/40 text-gold-primary rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition active:scale-95"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Mensaje</span>
                </button>

                <button
                  onClick={() => { haptics.selection(); setCancelWarn(true); }}
                  className="py-3 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-400 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition active:scale-95"
                >
                  <X className="w-4 h-4" />
                  <span>Cancelar viaje</span>
                </button>
              </div>
            </motion.div>
          )}

          {/* STATE 6: TRIP STARTED */}
          {passengerState === 'TRIP_STARTED' && (
            <motion.div
              key="trip_started"
              initial={{ y: 100, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 100, opacity: 0 }}
              className="p-5 rounded-3xl bg-surface/95 border border-border-custom backdrop-blur-xl shadow-2xl space-y-4 max-h-[calc(100dvh-16rem)] overflow-y-auto overscroll-contain no-scrollbar pointer-events-auto"
            >
              <div className="flex items-center justify-between border-b border-border-custom pb-3">
                <span className={`text-xs font-bold flex items-center gap-1.5 ${
                  activeTrip?.serviceType === 'REMOLCADA' ? 'text-amber-400' : 'text-gold-primary'
                }`}>
                  {activeTrip?.serviceType === 'REMOLCADA' ? (
                    <Wrench className="w-4 h-4 text-amber-400 animate-pulse" />
                  ) : (
                    <Bike className="w-4 h-4 text-gold-primary animate-pulse" />
                  )}
                  {activeTrip?.serviceType === 'REMOLCADA' ? 'Auxilio / Remolcada en curso' : 'Viaje en curso'}
                </span>
                <span className="text-xs text-text-secondary font-semibold">
                  {activeTrip?.serviceType === 'REMOLCADA' ? 'Hacia destino o taller' : 'En camino al destino'}
                </span>
              </div>

              {liveSignalInfo && (
                <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-bold tabular-nums ${signalToneClass(liveSignalInfo.level)}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${signalDotClass(liveSignalInfo.level)}`} />
                  <span>{liveSignalInfo.label}</span>
                </div>
              )}

              {activeTrip?.meter && <TaxiMeter meter={activeTrip.meter} km={activeTrip.meterKm || 0} role="PASSENGER" running extra={(Number((activeTrip as any).pickupFee) || 0) + (Number((activeTrip as any).cancelDebtAmount) || 0)} />}

              {isFeaturedDriver && (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-gold-primary/50 bg-gold-primary/15 px-3 py-1 text-[11px] font-extrabold text-gold-primary">
                  <Star className="h-3.5 w-3.5 fill-gold-primary text-gold-primary" />
                  <span>Conductor Destacado de la Semana</span>
                </div>
              )}

              {driverCard?.verified && <DriverIdentityCard card={driverCard} compact />}

              <div className="p-3 rounded-2xl bg-surface-2 border border-border-custom text-xs space-y-1.5">
                <p className="text-text-secondary">Destino: <span className="text-white font-bold">{activeTrip?.destination?.name || destination?.name}</span></p>
                {!activeTrip?.meter && <p className="text-text-secondary">Precio fijo: <span className="text-gold-primary font-bold">{activeTrip?.price || (activeTrip?.serviceType === 'REMOLCADA' ? 15 : 10)} BOB</span></p>}
                {Number((activeTrip as any)?.pickupFee) > 0 && <p className="text-[11px] text-text-secondary">Incluye {fmtBs(Number((activeTrip as any).pickupFee))} porque el conductor venía de lejos.</p>}
              </div>

              {/* Trip In Progress Notice */}
              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-400">
                <Check className="w-4 h-4 shrink-0 text-emerald-400" />
                <span className="font-medium text-[11px] leading-tight">
                  {activeTrip?.serviceType === 'REMOLCADA'
                    ? 'Remolcada en proceso hacia tu destino. Al llegar, el conductor finalizará el servicio.'
                    : 'En viaje con el conductor. Al llegar, el conductor finalizará el viaje.'}
                </span>
              </div>

              {activeTrip?.id && (
                <SosButton
                  rideId={activeTrip.id}
                  position={currentLocation ? { lat: currentLocation.lat, lng: currentLocation.lng } : null}
                />
              )}

              {/* Action Buttons: Chat & Cancel/Exit */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  onClick={() => setActiveTab('MESSAGES')}
                  className="py-3 bg-surface-2 hover:bg-surface border border-gold-primary/40 text-gold-primary rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition active:scale-95"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Mensaje</span>
                </button>

                <button
                  onClick={() => { haptics.selection(); setCancelWarn(true); }}
                  className="py-3 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-400 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition active:scale-95"
                >
                  <X className="w-4 h-4" />
                  <span>Cancelar / Salir</span>
                </button>
              </div>
            </motion.div>
          )}

          {/* STATE 7: TRIP COMPLETED */}
          {passengerState === 'TRIP_COMPLETED' && (
            <motion.div
              key="trip_completed"
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="p-6 rounded-3xl bg-surface/95 border border-border-custom backdrop-blur-xl shadow-2xl text-center space-y-4 max-h-[calc(100dvh-16rem)] overflow-y-auto overscroll-contain no-scrollbar pointer-events-auto"
            >
              <div className="w-14 h-14 rounded-full bg-gold-primary/20 border-2 border-gold-primary text-gold-primary flex items-center justify-center mx-auto shadow-lg shadow-gold-primary/20">
                <Check className="w-8 h-8 stroke-[3]" />
              </div>

              <div>
                <h3 className="text-xl font-black text-white">¡Llegaste!</h3>
                <p className="text-xs text-text-secondary mt-1">Has llegado seguro a tu destino.</p>
              </div>

              {/* Payment Section (CASH vs QR) */}
              <div className="p-4 rounded-2xl bg-surface-2 border border-border-custom text-left space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-text-secondary">Total a Pagar{activeTrip?.meter ? ` · taxímetro ${(activeTrip.meterKm || 0).toFixed(2).replace('.', ',')} km` : ''}</span>
                  <span className="text-lg font-black text-gold-primary">{activeTrip?.price || 10} BOB</span>
                </div>

                {activeTrip?.paymentMethod === 'QR' || selectedPaymentMethod === 'QR' ? (
                  <div className="p-3 rounded-xl bg-surface border border-gold-primary/30 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <QrCode className="w-4 h-4 text-gold-primary" />
                        Pago mediante QR Simple
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-gold-primary/20 text-gold-primary font-bold">
                        {region.name}
                      </span>
                    </div>

                    {/* QR Code Container */}
                    <div className="p-3 bg-white rounded-xl flex flex-col items-center justify-center">
                      <img 
                        src={`https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=LLAMAGO_PAY_${activeTrip?.id || 'DEMO'}_${activeTrip?.price || 10}BOB`}
                        alt="QR Pago LlamaGO"
                        className="w-32 h-32 rounded-lg"
                      />
                      <p className="text-[10px] text-zinc-800 font-bold mt-1.5 text-center">
                        Escanea desde tu app bancaria (BNB, BCP, Banco Unión, Fácil)
                      </p>
                    </div>

                    {/* QR Status / Action */}
                    {activeTrip?.paymentStatus === 'CONFIRMED' ? (
                      <div className="p-2.5 rounded-lg bg-emerald-500/20 border border-emerald-500 text-emerald-400 text-xs font-bold flex items-center justify-center gap-2">
                        <Check className="w-4 h-4" />
                        <span>¡Pago confirmado por el conductor!</span>
                      </div>
                    ) : (activeTrip?.paymentStatus === 'WAITING_DRIVER_CONFIRM' || qrPaymentSent) ? (
                      <div className="p-2.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center justify-center gap-2 animate-pulse">
                        <Clock className="w-4 h-4" />
                        <span>Esperando que el conductor apruebe el pago...</span>
                      </div>
                    ) : (
                      <button
                        onClick={handleNotifyQrPaid}
                        className="w-full py-2.5 bg-gold-primary text-background rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-md active:scale-95"
                      >
                        <Check className="w-4 h-4 stroke-[3]" />
                        <span>Ya transferí por QR (Avisar al chofer)</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="p-2.5 rounded-xl bg-surface border border-border-custom flex items-center justify-between text-xs">
                    <span className="text-text-secondary flex items-center gap-1.5">
                      <DollarSign className="w-4 h-4 text-emerald-400" />
                      Pago en Efectivo
                    </span>
                    <span className="font-bold text-white">Entrega {activeTrip?.price || 10} BOB al chofer</span>
                  </div>
                )}
              </div>

              {/* Rating selector atractivo e interactivo con estrellas */}
              <div className="p-4 rounded-3xl bg-surface-2 border border-border-custom space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-black text-white uppercase tracking-wider">¿Cómo estuvo el servicio?</p>
                  <span className="text-[11px] font-bold text-gold-primary">
                    {rating === 5 && '¡Excelente! 🌟 100 puntos'}
                    {rating === 4 && 'Muy bueno 👍'}
                    {rating === 3 && 'Regular 😐'}
                    {rating === 2 && 'Podría mejorar 👎'}
                    {rating === 1 && 'Malo ⚠️'}
                  </span>
                </div>

                <div className="flex justify-center gap-2.5 py-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => {
                        haptics.selection();
                        setRating(star);
                      }}
                      className="p-1 transition-all transform active:scale-125 hover:scale-110"
                    >
                      <Star
                        className={`w-8 h-8 transition-colors ${
                          star <= rating 
                            ? 'fill-gold-primary text-gold-primary drop-shadow-[0_0_8px_rgba(252,234,13,0.6)]' 
                            : 'text-neutral-600'
                        }`}
                      />
                    </button>
                  ))}
                </div>

                {/* Elogios rápidos clickables */}
                <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar pt-1">
                  {['🏍️ Conducción segura', '😊 Muy amable', '⏱️ Llegó al toque', '✨ Moto limpia', '💰 Tarifa justa'].map((compliment) => (
                    <button
                      key={compliment}
                      type="button"
                      onClick={() => {
                        haptics.selection();
                        setReviewText(prev => prev ? `${prev}, ${compliment}` : compliment);
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-surface hover:bg-gold-primary/20 border border-gold-primary/30 text-white font-semibold text-[11px] whitespace-nowrap active:scale-95 transition shrink-0"
                    >
                      {compliment}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  value={reviewText}
                  onChange={(e) => setReviewText(e.target.value)}
                  placeholder="Escribe un comentario para el conductor (opcional)..."
                  className="w-full bg-surface border border-border-custom rounded-2xl py-2.5 px-3.5 text-xs text-white placeholder-text-secondary focus:outline-none focus:border-gold-primary transition"
                />
              </div>

              <div className="space-y-2 pt-1">
                <button
                  onClick={() => handleFinishTrip(false)}
                  className="w-full py-3.5 bg-gradient-to-r from-gold-primary via-gold-primary to-gold-light text-background rounded-2xl font-black text-sm uppercase tracking-wider shadow-xl shadow-gold-primary/25 hover:brightness-110 transition active:scale-95 flex items-center justify-center gap-2"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>Calificar y Finalizar</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleFinishTrip(true)}
                  className="w-full py-2 text-xs font-semibold text-text-secondary hover:text-white transition"
                >
                  Omitir calificación
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* SUPER ANIMATED DRIVER INSPECTION BUBBLE (Framer Motion) */}
      <AnimatePresence>
        {selectedDriver && (
          <motion.div
            initial={{ scale: 0.85, opacity: 0, y: 50 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.85, opacity: 0, y: 35 }}
            transition={{ type: 'spring', damping: 22, stiffness: 350 }}
            className="absolute inset-x-4 bottom-4 z-40 max-w-sm mx-auto pointer-events-auto"
          >
            <div className="relative p-4 rounded-3xl bg-surface/95 backdrop-blur-xl border-2 border-gold-primary/60 shadow-[0_20px_50px_rgba(0,0,0,0.85),0_0_30px_rgba(252,234,13,0.25)] text-white overflow-hidden space-y-3">
              
              {/* Gold Shimmer Ambient Aura */}
              <div className="absolute top-0 right-0 w-36 h-36 bg-gold-primary/15 rounded-full blur-2xl pointer-events-none" />

              {/* TOP HEADER: Estado En Línea y Vehículo */}
              <div className="flex items-center justify-between pb-3 border-b border-border-custom/80">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-gold-primary/20 via-gold-primary/10 to-transparent border border-gold-primary/50 flex items-center justify-center text-gold-primary shadow-inner">
                    <Bike className="w-5 h-5 stroke-[2.2]" />
                  </div>
                  <div>
                    <span className="text-[9px] font-black text-gold-primary uppercase tracking-widest block">
                      {selectedDriver.motorcycle ? 'Vehículo Registrado' : 'Conductor'}
                    </span>
                    <h4 className="text-sm font-black text-white tracking-wide">
                      {selectedDriver.motorcycle || 'Mototaxi'}
                    </h4>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {selectedDriver.plate ? (
                    <span className="px-2.5 py-1 rounded-xl bg-surface-2 border border-gold-primary/40 font-mono text-xs font-black text-gold-light tracking-wider shadow-sm">
                      {selectedDriver.plate}
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-bold text-emerald-400 tracking-wide flex items-center gap-1 shadow-sm">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      <span>En línea</span>
                    </span>
                  )}
                  <button
                    onClick={() => {
                      haptics.selection();
                      setSelectedDriverId(null);
                    }}
                    className="w-7 h-7 rounded-full bg-surface-2 hover:bg-gold-primary/20 text-text-secondary hover:text-white flex items-center justify-center transition active:scale-90"
                    title="Cerrar"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* DRIVER INFO: Avatar con inicial real, Nombre, Clasificación real de su perfil, Viajes reales */}
              <div className="flex items-center gap-3">
                <div className="relative shrink-0">
                  {selectedDriver.avatar && selectedDriver.avatar.startsWith('http') && !selectedDriver.avatar.includes('unsplash') ? (
                    <img 
                      src={selectedDriver.avatar} 
                      alt={selectedDriver.name} 
                      className="w-12 h-12 rounded-2xl object-cover border-2 border-gold-primary/50 shadow-md"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-gold-primary/30 to-surface-2 border-2 border-gold-primary/60 flex items-center justify-center text-gold-primary font-black text-lg shadow-md">
                      {selectedDriver.name ? selectedDriver.name.charAt(0).toUpperCase() : 'C'}
                    </div>
                  )}
                  <div className="w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-surface absolute -bottom-0.5 -right-0.5 shadow-sm" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h5 className="font-bold text-sm text-white truncate">{selectedDriver.name || 'Conductor'}</h5>
                    <ShieldCheck className="w-4 h-4 text-gold-primary shrink-0" />
                  </div>
                  <div className="flex items-center gap-2 mt-0.5 text-xs text-text-secondary">
                    <span className="flex items-center gap-1 text-gold-primary font-bold">
                      <Star className="w-3.5 h-3.5 fill-gold-primary" />
                      <span>{selectedDriver.rating ? Number(selectedDriver.rating).toFixed(1) : 'Nuevo ✨'}</span>
                    </span>
                    <span>•</span>
                    <span>{selectedDriver.trips ?? 0} viajes</span>
                  </div>
                </div>
              </div>

              {/* REAL-TIME COMPASS & HEADING DIRECTION BADGE */}
              <div className="p-2.5 rounded-2xl bg-surface-2/90 border border-border-custom flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-xl bg-gold-primary/10 border border-gold-primary/30 flex items-center justify-center text-gold-primary shadow-sm">
                    <Compass 
                      className="w-4 h-4 transition-transform duration-500" 
                      style={{ transform: `rotate(${selectedDriver.heading || 0}deg)` }}
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-text-secondary block">Rumbo en vivo</span>
                    <span className="font-extrabold text-white text-[11px] flex items-center gap-1">
                      <span>{getBearingDirectionLabel(selectedDriver.heading || 0)}</span>
                      <span className="text-gold-light text-[10px]">({selectedDriver.heading || 0}°)</span>
                      <span className="text-text-secondary text-[10px] font-normal">
                        {selectedDriver.speed && selectedDriver.speed > 0 ? `• ${selectedDriver.speed} km/h` : '• En parada'}
                      </span>
                    </span>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-[10px] text-text-secondary block">Distancia</span>
                  <span className="font-black text-gold-primary text-[11px]">
                    {currentLocation 
                      ? formatDistance(calculateDistanceMeters(currentLocation.lat, currentLocation.lng, selectedDriver.currentLocation.lat, selectedDriver.currentLocation.lng))
                      : `En ${region.name}`}
                  </span>
                </div>
              </div>

              {/* STATUS INDICATOR (SEÑAL Y VELOCIDAD REAL EN VIVO) */}
              {(() => {
                const info = evaluateDriverSignal(selectedDriver.lastActiveMs, signalNowMs, selectedDriver.speed || 0);
                return (
                  <div className={`py-2 px-3 rounded-2xl border flex items-center justify-center gap-2 text-xs font-bold tabular-nums ${signalToneClass(info.level)}`}>
                    <span className={`w-2 h-2 rounded-full ${signalDotClass(info.level)} ${info.level === 'live' ? 'animate-pulse' : ''}`} />
                    <span>{info.label}</span>
                  </div>
                );
              })()}

            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MODAL DE NEGOCIACIÓN EN TIEMPO REAL */}
      <NegotiationChatModal />
    </div>
  );
};
