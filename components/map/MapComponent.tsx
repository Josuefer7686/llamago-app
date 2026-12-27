'use client';

import { useEffect, useState, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents, Polyline, Circle, CircleMarker } from 'react-leaflet';
import L from 'leaflet';
import { regionOf, regionAt } from '@/lib/regions';
import { useAppStore } from '@/store/useAppStore';
import { DriverData, VehicleType } from '@/services/mockData';
import { apiService } from '@/services/apiService';
import { Bike } from 'lucide-react';
import { VehicleIcon, getVehicleSvgString } from '@/components/ui/VehicleIcon';
import { haptics } from '@/utils/haptics';
import { audio } from '@/utils/audio';
import { fetchLiveRoute } from '@/utils/routing';
import { usePlaces } from '@/hooks/usePlaces';
import { useHotspots } from '@/hooks/useHotspots';
import { usePassengersOnline } from '@/hooks/usePassengersOnline';
import { placeIconHtml } from '@/lib/placeIcons';
import { useSurge } from '@/hooks/useSurge';
import { RainStormOverlay } from '@/components/shared/RainStormOverlay';
import { FireworksCanvas } from '@/components/shared/FireworksCanvas';
import type { DestinationOption } from '@/services/mockData';

// Fix Leaflet default icon paths
if (typeof window !== 'undefined') {
  delete (L.Icon.Default.prototype as any)._getIconUrl;
  L.Icon.Default.mergeOptions({
    iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
    iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
    shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
  });
}

function getZoomScale(zoom: number): number {
  if (zoom >= 19) return 0.65;
  if (zoom >= 18) return 0.75;
  if (zoom >= 17) return 0.85;
  if (zoom >= 16) return 0.92;
  return 1.0;
}

function getUserIcon(scale = 1.0) {
  return new L.DivIcon({
    html: `
      <div style="position: relative; width: 26px; height: 26px; display: flex; align-items: center; justify-content: center; transform: scale(${scale}); transform-origin: center center;">
        <div style="position: absolute; inset: -8px; background: rgba(252,234,13,0.35); border-radius: 50%; animation: ping 2s cubic-bezier(0,0,0.2,1) infinite;"></div>
        <div style="width: 22px; height: 22px; background: #FCEA0D; border: 3px solid #0C0C0C; border-radius: 50%; box-shadow: 0 0 14px rgba(252,234,13,0.85);"></div>
      </div>
    `,
    className: 'custom-user-marker',
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  });
}

function getPassengerPickupIcon(isRescue = false, scale = 1.0) {
  const color = isRescue ? '#F97316' : '#38BDF8';
  return new L.DivIcon({
    html: `
      <div style="position: relative; width: 34px; height: 34px; display: flex; align-items: center; justify-content: center; transform: scale(${scale}); transform-origin: center center;">
        <div style="position: absolute; inset: -6px; background: ${isRescue ? 'rgba(249,115,22,0.35)' : 'rgba(56,189,248,0.35)'}; border-radius: 50%; animation: ping 1.8s cubic-bezier(0,0,0.2,1) infinite;"></div>
        <div style="width: 28px; height: 28px; background: #0C0C0C; border: 2.5px solid ${color}; border-radius: 50%; display: flex; align-items: center; justify-content: center; box-shadow: 0 0 16px ${isRescue ? 'rgba(249,115,22,0.85)' : 'rgba(56,189,248,0.85)'};">
          ${isRescue 
            ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>`
            : `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`
          }
        </div>
      </div>
    `,
    className: 'custom-pickup-marker',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  });
}

function getDestIcon(scale = 1.0) {
  return new L.DivIcon({
    html: `
      <div style="width: 26px; height: 26px; background: #0C0C0C; border: 3px solid #FCEA0D; border-radius: 50%; display: flex; align-items: center; justify-content: center; box-shadow: 0 0 14px rgba(252,234,13,0.7); transform: scale(${scale}); transform-origin: center center;">
        <div style="width: 8px; height: 8px; background: #FCEA0D; border-radius: 50%;"></div>
      </div>
    `,
    className: 'custom-dest-marker',
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  });
}

/**
 * Creates dynamic vehicle marker with:
 * - Directional pointer cone showing heading
 * - High-resolution PNG line-art vehicle icon (Mototaxi, Motocar, Taxi Auto)
 * - Ambient pulse ring
 * - Responsive zoom scale
 */
function getVehicleIcon(
  vehicleType: VehicleType = 'MOTOTAXI',
  active = false, 
  heading = 0, 
  isMoving = false, 
  scale = 1.0,
  christmas = false
) {
  const strokeColor = active ? '#FFE885' : '#FCEA0D';
  const rotation = heading || 0;
  const vehicleSvg = getVehicleSvgString(vehicleType, strokeColor, 22);
  const santaImg = vehicleType === 'TAXI_AUTO'
    ? '/christmas/map-santa-auto.png'
    : vehicleType === 'MOTOCAR'
      ? '/christmas/map-santa-motocar.png'
      : '/christmas/map-santa-mototaxi.png';
  const santaHatBadge = '';
  
  return new L.DivIcon({
    html: `
      <div style="position: relative; width: 46px; height: 46px; display: flex; align-items: center; justify-content: center; cursor: pointer; transform: scale(${scale}); transform-origin: center center;">
        <!-- Directional Pointer Arrow -->
        <div style="position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; transform: rotate(${rotation}deg); transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1); pointer-events: none;">
          <div style="position: absolute; top: -8px; width: 0; height: 0; border-left: 7px solid transparent; border-right: 7px solid transparent; border-bottom: 11px solid ${christmas ? '#EF4444' : '#FCEA0D'}; filter: drop-shadow(0 0 6px rgba(252,234,13,0.95));"></div>
        </div>

        <!-- Ambient Golden Pulse Ring -->
        <div style="position: absolute; inset: -4px; border-radius: 50%; background: ${christmas ? 'rgba(239,68,68,0.24)' : 'rgba(252,234,13,0.25)'}; ${isMoving || active ? 'animation: ping 1.8s cubic-bezier(0,0,0.2,1) infinite;' : ''} pointer-events: none;"></div>

        <!-- Inner Vehicle Bubble with native vector SVG icon or Christmas Santa marker -->
        ${christmas
          ? `<img src="${santaImg}" alt="" style="width: 44px; height: 44px; object-fit: contain; transform: scale(${active ? 1.15 : 1}); pointer-events: none; filter: drop-shadow(0 3px 8px rgba(0,0,0,0.75));" />`
          : `<div style="width: 38px; height: 38px; background: #0C0C0C; border: 2.5px solid ${strokeColor}; border-radius: 50%; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 14px rgba(0,0,0,0.85), 0 0 ${active ? '18px rgba(252,234,13,0.9)' : '10px rgba(252,234,13,0.45)'}; transform: scale(${active ? 1.15 : 1}); pointer-events: none;">
              <div style="transform: rotate(${rotation}deg); transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1); display: flex; align-items: center; justify-content: center; pointer-events: none; filter: drop-shadow(0 0 2px rgba(252,234,13,0.5));">
                ${vehicleSvg}
              </div>
            </div>`
        }

        ${santaHatBadge}
        <!-- Online Green Status Indicator Dot -->
        <div style="position: absolute; bottom: 1px; right: 1px; width: 11px; height: 11px; background: #10B981; border: 2px solid #0C0C0C; border-radius: 50%; box-shadow: 0 0 6px #10B981; pointer-events: none;"></div>
      </div>
    `,
    className: 'custom-moto-marker-interactive',
    iconSize: [46, 46],
    iconAnchor: [23, 23],
  });
}

function getMotoIcon(active = false, heading = 0, isMoving = false, scale = 1.0) {
  return getVehicleIcon('MOTOTAXI', active, heading, isMoving, scale);
}

function MapInteractionTracker({ 
  onMapClick, 
  onZoomChange 
}: { 
  onMapClick: () => void; 
  onZoomChange: (z: number) => void;
}) {
  useMapEvents({
    click: () => onMapClick(),
    zoomend: (e) => onZoomChange(e.target.getZoom()),
  });
  return null;
}

/**
 * MapUpdater:
 * STRICT RULE: ZERO automatic camera recentering or auto-zoom!
 * The map camera NEVER moves on its own when going online, receiving trips, or panning/zooming.
 * The ONLY action that recenters the camera is when the user explicitly clicks the "Mi Ubicación" button.
 */
function MapUpdater({ 
  recenterTrigger = 0,
}: { 
  recenterTrigger?: number;
}) {
  const map = useMap();
  const prevTriggerRef = useRef<number>(recenterTrigger);

  // Invalidate map size once on mount
  useEffect(() => {
    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 200);
    return () => clearTimeout(timer);
  }, [map]);

  // Recenter map ONLY when the "Mi Ubicación" custom event fires
  useEffect(() => {
    const handleRecenter = (e?: any) => {
      const state = useAppStore.getState();
      const targetLat = e?.detail?.lat ?? state.currentLocation?.lat ?? regionOf(state.regionId).center.lat;
      const targetLng = e?.detail?.lng ?? state.currentLocation?.lng ?? regionOf(state.regionId).center.lng;
      
      map.stop();
      map.invalidateSize();
      try {
        map.flyTo([targetLat, targetLng], 16, { animate: true, duration: 0.6 });
      } catch {
        map.setView([targetLat, targetLng], 16, { animate: true });
      }
    };

    window.addEventListener('llamago:recenter_map', handleRecenter);
    return () => window.removeEventListener('llamago:recenter_map', handleRecenter);
  }, [map]);

  // Recenter map ONLY when the "Mi Ubicación" button increments recenterTrigger
  useEffect(() => {
    if (recenterTrigger > 0 && recenterTrigger !== prevTriggerRef.current) {
      prevTriggerRef.current = recenterTrigger;
      const state = useAppStore.getState();
      const targetLat = state.currentLocation?.lat ?? regionOf(state.regionId).center.lat;
      const targetLng = state.currentLocation?.lng ?? regionOf(state.regionId).center.lng;
      map.stop();
      map.invalidateSize();
      try {
        map.flyTo([targetLat, targetLng], 16, { animate: true, duration: 0.6 });
      } catch {
        map.setView([targetLat, targetLng], 16, { animate: true });
      }
    }
  }, [recenterTrigger, map]);

  return null;
}

const heatColor = (heat: number) => (heat >= 70 ? '#F97316' : heat >= 40 ? '#F59E0B' : '#FCEA0D');
const flameIconCache = new Map<string, L.DivIcon>();
function flameIcon(heat: number) {
  const c = heatColor(heat);
  const key = c;
  let ic = flameIconCache.get(key);
  if (!ic) {
    ic = new L.DivIcon({
      html: `<div style="width:30px;height:30px;border-radius:50%;background:#0C0C0C;border:2px solid ${c};display:flex;align-items:center;justify-content:center;box-shadow:0 0 16px ${c}"><svg width="16" height="16" viewBox="0 0 24 24" fill="${c}" stroke="none"><path d="M12 2c1 3.5-1.5 5.5-1.5 8 0 1.4 1 2.5 2.3 2.5 1.6 0 2.4-1.4 2.2-3 2 1.5 3 3.7 3 6A6 6 0 0 1 6 15.5C6 10.5 11 8 12 2z"/></svg></div>`,
      className: '', iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -16],
    });
    flameIconCache.set(key, ic);
  }
  return ic;
}

/** Pasajeros con la app abierta, para el conductor que espera: puntos azules en su zona (sin nombre). */
function PassengersLayer() {
  const { points } = usePassengersOnline(true);
  return (
    <>
      {points.map((p, i) => (
        <CircleMarker key={i} center={[p.lat, p.lng]} radius={8} interactive={false}
          pathOptions={{ color: '#fff', weight: 2, fillColor: '#3B82F6', fillOpacity: 0.9 }} />
      ))}
    </>
  );
}

/** Zonas calientes (de "caza") en el mapa del conductor: círculos de calor + llama con explicación. */
function HotspotLayer() {
  const { hotspots, learned } = useHotspots(true, 'ride');
  return (
    <>
      {hotspots.map((h) => (
        <Circle
          key={`c-${h.id}`} center={[h.lat, h.lng]} radius={230}
          pathOptions={{ color: heatColor(h.heat), weight: 1.5, opacity: 0.7, fillColor: heatColor(h.heat), fillOpacity: 0.12 + h.heat / 600 }}
          interactive={false}
        />
      ))}
      {hotspots.map((h) => (
        <Marker key={`f-${h.id}`} position={[h.lat, h.lng]} icon={flameIcon(h.heat)} zIndexOffset={-200}>
          <Popup closeButton={false} className="llamago-place-popup">
            <div style={{ minWidth: 170 }}>
              <div style={{ fontWeight: 800, fontSize: 14 }}>🔥 {h.suggested ? 'Zona típica' : 'Zona caliente'}</div>
              {h.name && <div style={{ fontSize: 12, marginTop: 2 }}>{h.name}</div>}
              <div style={{ fontSize: 12, opacity: 0.75, marginTop: 4, lineHeight: 1.35 }}>
                {h.suggested || !learned
                  ? 'Lugar con mucho movimiento. Cuando haya más viajes, LlamaGO aprenderá las zonas reales.'
                  : `${h.atThisHour} pedido${h.atThisHour === 1 ? '' : 's'} a esta hora · ${h.total} en el último mes y medio.`}
              </div>
            </div>
          </Popup>
        </Marker>
      ))}
    </>
  );
}

const placeIconCache = new Map<string, L.DivIcon>();
function placeIcon(p: DestinationOption, label: boolean) {
  const key = `${p.id}|${label}`;
  let ic = placeIconCache.get(key);
  if (!ic) {
    ic = new L.DivIcon({ html: placeIconHtml(p.category, p.kind, p.name, label), className: '', iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -14] });
    placeIconCache.set(key, ic);
  }
  return ic;
}

const MAX_PLACE_MARKERS = 70;
const PLACES_MIN_ZOOM = 16;

/**
 * Lugares de referencia (farmacias, bancos, colegios…) con su icono. Solo se dibujan de cerca (zoom ≥ 16)
 * y los que están en pantalla (máx. 70, los más cercanos al centro), para que el mapa se lea limpio. Con zoom ≥ 17 muestran su nombre.
 */
function PlaceMarkers({ canGo }: { canGo: boolean }) {
  const places = usePlaces();
  const map = useMap();
  const [view, setView] = useState(() => ({ b: map.getBounds().pad(0.2), z: map.getZoom() }));
  useMapEvents({ moveend: () => setView({ b: map.getBounds().pad(0.2), z: map.getZoom() }) });
  if (view.z < PLACES_MIN_ZOOM) return null;
  const c = map.getCenter();
  const shown = places
    .filter((p) => (p.rank ?? 1) <= 1 && view.b.contains([p.lat, p.lng]))
    .sort((a, b) => Math.hypot(a.lat - c.lat, a.lng - c.lng) - Math.hypot(b.lat - c.lat, b.lng - c.lng))
    .slice(0, MAX_PLACE_MARKERS);
  const label = view.z >= 17;
  return (
    <>
      {shown.map((p) => (
        <Marker key={p.id} position={[p.lat, p.lng]} icon={placeIcon(p, label)} zIndexOffset={-500}>
          <Popup closeButton={false} className="llamago-place-popup" autoPanPaddingTopLeft={[16, 170]} autoPanPaddingBottomRight={[16, 220]}>
            <div style={{ minWidth: 150 }}>
              <div style={{ fontWeight: 800, fontSize: 14, lineHeight: 1.2 }}>{p.name}</div>
              <div style={{ fontSize: 12, opacity: 0.7, marginTop: 2 }}>{p.kind || 'Lugar'}</div>
              {canGo && (
                <button
                  type="button"
                  onClick={() => { haptics.impact(); map.closePopup(); window.dispatchEvent(new CustomEvent('llamago:go_place', { detail: p })); }}
                  style={{ marginTop: 8, width: '100%', minHeight: 36, borderRadius: 10, background: '#FCEA0D', color: '#0C0C0C', fontWeight: 900, fontSize: 13, border: 0 }}
                >
                  Ir aquí
                </button>
              )}
            </div>
          </Popup>
        </Marker>
      ))}
    </>
  );
}

/** Avisa el centro del mapa (para "elegir en el mapa"): al terminar de mover y cuando se lo piden. */
function MapCenterReporter() {
  const map = useMap();
  const emit = () => {
    const c = map.getCenter();
    window.dispatchEvent(new CustomEvent('llamago:map_center', { detail: { lat: c.lat, lng: c.lng } }));
  };
  useMapEvents({
    movestart: () => window.dispatchEvent(new Event('llamago:map_move_start')),
    moveend: emit,
  });
  // Al montar (por si alguien ya estaba esperando el centro)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(emit, 300); return () => clearTimeout(t); }, [map]);
  useEffect(() => {
    window.addEventListener('llamago:map_center_request', emit);
    return () => window.removeEventListener('llamago:map_center_request', emit);
  });
  return null;
}

export default function MapComponent() {
  const { 
    user, currentLocation, destination, role, passengerState, driverState, 
    assignedDriver, onlineDrivers, setOnlineDrivers,
    selectedDriverId, setSelectedDriverId,
    mapRecenterTrigger, activeTrip, urbanServiceType,
    pendingRequest
  } = useAppStore();

  const [currentZoom, setCurrentZoom] = useState<number>(15);
  const [skyBurstKey, setSkyBurstKey] = useState<number>(0);
  const skyArmedRef = useRef(true);

  const handleZoomChange = (newZoom: number) => {
    setCurrentZoom(newZoom);
    if (newZoom <= 12 && skyArmedRef.current) {
      skyArmedRef.current = false;
      setSkyBurstKey((k) => k + 1);
    } else if (newZoom >= 14) {
      skyArmedRef.current = true;
    }
  };

  // Initial center on mount (never recalculated)
  // (sin GPS todavía: el centro de la región donde se usó la app la última vez, p. ej. Santa Cruz)
  const [mapCenter] = useState<[number, number]>(() => {
    const st = useAppStore.getState();
    const c = st.currentLocation;
    if (c && c.name !== 'Plaza Principal (Riberalta)') return [c.lat, c.lng];
    const r = regionOf(st.regionId).center;
    return [r.lat, r.lng];
  });

  // Service type: MOTOTAXI, MOTOCAR, TAXI_AUTO, REMOLCADA
  const serviceType = activeTrip?.serviceType || pendingRequest?.serviceType || urbanServiceType || 'MOTOTAXI';
  const isRescue = serviceType === 'REMOLCADA';
  const surge = useSurge();
  // Sin gorros navideños en autos ni motos: siempre el ícono real de cada vehículo
  const xmas = false;

  // Subscribe to real-time online drivers from Hybrid SyncBus & Firestore
  useEffect(() => {
    const unsubscribe = apiService.subscribeToOnlineDrivers((drivers) => {
      setOnlineDrivers(drivers);
    });
    return () => unsubscribe();
  }, [setOnlineDrivers]);

  // Strict map filtering: If mode is MOTOCAR show only motocars; if TAXI_AUTO show only taxi autos; etc.
  const activeDriversList: DriverData[] = onlineDrivers.filter((driver) => {
    // solo conductores de esta ciudad
    const dl = driver.currentLocation;
    if (dl && regionAt(dl.lat, dl.lng) !== useAppStore.getState().regionId) return false;
    const vType = driver.vehicleType || 'MOTOTAXI';
    if (urbanServiceType === 'MOTOCAR') {
      return vType === 'MOTOCAR';
    }
    if (urbanServiceType === 'TAXI_AUTO') {
      return vType === 'TAXI_AUTO';
    }
    if (urbanServiceType === 'REMOLCADA') {
      return vType === 'MOTOTAXI' || vType === 'MOTOCAR';
    }
    // MOTOTAXI mode
    return vType === 'MOTOTAXI';
  });

  // Real assigned driver lookup from full list (not filtered out if assigned)
  const liveAssignedDriver = onlineDrivers.find((d) => d.id === assignedDriver?.id) || assignedDriver;

  // Selected driver coordinate
  const selectedDriver = onlineDrivers.find((d) => d.id === selectedDriverId) || null;

  // =========================================================================
  // DYNAMIC ROUTE DETERMINATION
  // =========================================================================
  let routeOrigin: [number, number] | null = null;
  let routeTarget: [number, number] | null = null;

  if (role === 'PASSENGER') {
    if (passengerState === 'CONFIRMING' && currentLocation && destination?.lat && destination?.lng) {
      // Pre-booking route preview
      routeOrigin = [currentLocation.lat, currentLocation.lng];
      routeTarget = [destination.lat, destination.lng];
    } else if ((passengerState === 'DRIVER_FOUND' || passengerState === 'NEGOTIATING') && liveAssignedDriver?.currentLocation) {
      // Assigned driver is heading to passenger's pickup spot
      routeOrigin = [liveAssignedDriver.currentLocation.lat, liveAssignedDriver.currentLocation.lng];
      routeTarget = currentLocation 
        ? [currentLocation.lat, currentLocation.lng] 
        : (activeTrip?.pickup ? [activeTrip.pickup.lat, activeTrip.pickup.lng] : null);
    }
    // Durante TRIP_STARTED no se traza ruta fija en el mapa (se coordina en persona)
  } else if (role === 'DRIVER') {
    if (driverState === 'RIDE_REQUEST' && pendingRequest?.pickup && currentLocation) {
      // 🌟 DRIVER SEES INCOMING TRIP: Trace route from driver's GPS to passenger pickup!
      routeOrigin = [currentLocation.lat, currentLocation.lng];
      routeTarget = [pendingRequest.pickup.lat, pendingRequest.pickup.lng];
    } else if ((driverState === 'GOING_TO_PASSENGER' || activeTrip?.status === 'GOING_TO_PASSENGER' || activeTrip?.status === 'NEGOTIATING') && activeTrip?.pickup && currentLocation) {
      // Driver accepted and is navigating to passenger's pickup location
      routeOrigin = [currentLocation.lat, currentLocation.lng];
      routeTarget = [activeTrip.pickup.lat, activeTrip.pickup.lng];
    }
    // Durante TRIP_STARTED no se traza ruta fija en el mapa
  }

  // Live street turn-by-turn route state
  const [liveRoutePoints, setLiveRoutePoints] = useState<[number, number][]>([]);

  // Coordinate key rounded to 4 decimals (~11m) to trigger recalculation on movement & deviation
  const originKey = routeOrigin ? `${routeOrigin[0].toFixed(4)},${routeOrigin[1].toFixed(4)}` : '';
  const targetKey = routeTarget ? `${routeTarget[0].toFixed(4)},${routeTarget[1].toFixed(4)}` : '';

  useEffect(() => {
    let isMounted = true;

    if (!routeOrigin || !routeTarget) {
      Promise.resolve().then(() => {
        if (isMounted) setLiveRoutePoints([]);
      });
      return () => {
        isMounted = false;
      };
    }

    const startPoint = routeOrigin;
    const endPoint = routeTarget;

    fetchLiveRoute(startPoint[0], startPoint[1], endPoint[0], endPoint[1])
      .then((points) => {
        if (isMounted) {
          setLiveRoutePoints(points);
        }
      })
      .catch(() => {
        if (isMounted) {
          setLiveRoutePoints([startPoint, endPoint]);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [originKey, targetKey, routeOrigin, routeTarget]);

  // Dynamic zoom scale factor for markers
  const markerScale = getZoomScale(currentZoom);

  return (
    <div className="w-full h-full absolute inset-0 z-0 overflow-hidden">
      <MapContainer 
        center={mapCenter} 
        zoom={15} 
        minZoom={10}
        maxZoom={19}
        scrollWheelZoom={true} 
        zoomControl={false}
        className="w-full h-full"
      >
        <TileLayer
          attribution='&copy; OpenStreetMap'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
          maxNativeZoom={19}
        />
        <MapUpdater 
          recenterTrigger={mapRecenterTrigger}
        />
        <MapCenterReporter />
        {role === 'DRIVER' && driverState === 'ONLINE' && <HotspotLayer />}
        {role === 'DRIVER' && (driverState === 'ONLINE' || driverState === 'OFFLINE') && <PassengersLayer />}
        <PlaceMarkers canGo={role === 'PASSENGER' && ['IDLE', 'LOCATION_READY', 'LOCATION_LOADING', 'CONFIRMING'].includes(passengerState)} />
        <MapInteractionTracker 
          onMapClick={() => setSelectedDriverId(null)} 
          onZoomChange={handleZoomChange}
        />
        
        {/* User / Driver Live Location */}
        {currentLocation && (
          <Marker 
            position={[currentLocation.lat, currentLocation.lng]} 
            icon={role === 'DRIVER' ? getVehicleIcon(user?.vehicleType || 'MOTOTAXI', true, currentLocation.heading || 0, true, markerScale, xmas) : getUserIcon(markerScale)} 
          />
        )}

        {/* Incoming Trip Request Pickup Marker for Driver */}
        {role === 'DRIVER' && driverState === 'RIDE_REQUEST' && pendingRequest?.pickup && (
          <Marker 
            position={[pendingRequest.pickup.lat, pendingRequest.pickup.lng]} 
            icon={getPassengerPickupIcon(pendingRequest.serviceType === 'REMOLCADA', markerScale)} 
          />
        )}

        {/* Passenger Pickup Location Marker for Driver when en route */}
        {role === 'DRIVER' && (driverState === 'GOING_TO_PASSENGER' || activeTrip?.status === 'GOING_TO_PASSENGER' || activeTrip?.status === 'NEGOTIATING') && activeTrip?.pickup && (
          <Marker 
            position={[activeTrip.pickup.lat, activeTrip.pickup.lng]} 
            icon={getPassengerPickupIcon(isRescue, markerScale)} 
          />
        )}
        
        {/* Destination Location Marker (solo en confirmación previa de pasajero) */}
        {role === 'PASSENGER' && passengerState === 'CONFIRMING' && destination?.lat && destination?.lng && (
          <Marker 
            position={[destination.lat, destination.lng]} 
            icon={getDestIcon(markerScale)} 
          />
        )}

        {/* 🌟 LUXURY ANIMATED STREET ROUTE (TURN-BY-TURN & DEVIATION AWARE) */}
        {liveRoutePoints.length >= 2 && (
          <>
            {/* Layer 1: Ambient Glow / Aura Pulse */}
            <Polyline 
              positions={liveRoutePoints}
              pathOptions={{
                color: isRescue ? '#F97316' : '#FCEA0D',
                weight: 10,
                opacity: 0.38,
                lineCap: 'round',
                lineJoin: 'round',
                className: isRescue ? 'llamago-route-glow-rescue' : 'llamago-route-glow-gold'
              }}
            />

            {/* Layer 2: Solid High-Contrast Street Route Line */}
            <Polyline 
              positions={liveRoutePoints}
              pathOptions={{
                color: isRescue ? '#EA580C' : '#FCEA0D',
                weight: 5,
                opacity: 0.88,
                lineCap: 'round',
                lineJoin: 'round'
              }}
            />

            {/* Layer 3: Laser Dash Pulses Flowing in Direction of Travel */}
            <Polyline 
              positions={liveRoutePoints}
              pathOptions={{
                color: isRescue ? '#FFF7ED' : '#FFFFFF',
                weight: 2.8,
                opacity: 0.95,
                lineCap: 'round',
                lineJoin: 'round',
                className: isRescue ? 'llamago-route-flow-rescue' : 'llamago-route-flow-gold'
              }}
            />
          </>
        )}

        {/* Real Assigned Driver Live Location during Active Trip (Passenger View) */}
        {role === 'PASSENGER' && (passengerState === 'DRIVER_FOUND' || passengerState === 'NEGOTIATING' || passengerState === 'TRIP_STARTED') && liveAssignedDriver?.currentLocation && (
          <Marker 
            key={liveAssignedDriver.id || 'assigned_driver'} 
            position={[liveAssignedDriver.currentLocation.lat, liveAssignedDriver.currentLocation.lng]} 
            icon={getVehicleIcon(liveAssignedDriver.vehicleType || 'MOTOTAXI', true, liveAssignedDriver.heading || 0, (liveAssignedDriver.speed || 0) > 0, markerScale, xmas)} 
          />
        )}
        
        {/* Real Online Vehicles on Map with Real-time Heading & Tap Interaction */}
        {role === 'PASSENGER' && (
          passengerState === 'IDLE' || 
          passengerState === 'LOCATION_READY' || 
          passengerState === 'CONFIRMING' || 
          passengerState === 'SEARCHING_DRIVER'
        ) && (
          <>
            {activeDriversList
              .filter((d) => d?.currentLocation?.lat && d?.currentLocation?.lng)
              .map((driver) => {
                const isSelected = selectedDriverId === driver.id;
                const isAssigned = assignedDriver?.id === driver.id;
                const heading = driver.heading || 0;
                const isMoving = (driver.speed || 0) > 0;
                const vType = driver.vehicleType || 'MOTOTAXI';

                let vLabel = 'Mototaxi';
                if (vType === 'MOTOCAR') {
                  vLabel = 'Motocar / Carga';
                } else if (vType === 'TAXI_AUTO') {
                  vLabel = 'Taxi Auto';
                }

                return (
                  <Marker 
                    key={driver.id} 
                    position={[driver.currentLocation.lat, driver.currentLocation.lng]} 
                    icon={getVehicleIcon(vType, isSelected || isAssigned, heading, isMoving, markerScale, xmas)}
                    eventHandlers={{
                      click: (e) => {
                        L.DomEvent.stopPropagation(e as any);
                        haptics.impact();
                        audio.tabClick();
                        setSelectedDriverId(driver.id);
                      }
                    }}
                  >
                    {isSelected && (
                      <Popup
                        position={[driver.currentLocation.lat, driver.currentLocation.lng]}
                        closeButton={false}
                        autoPan={false}
                        className="custom-leaflet-moto-popup"
                        offset={[0, -28]}
                      >
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-[#0C0C0C]/95 border-2 border-[#FCEA0D] text-xs font-black text-white shadow-[0_4px_20px_rgba(252,234,13,0.5)] animate-in fade-in zoom-in-95 duration-200">
                          <VehicleIcon type={vType} className="w-4 h-4 text-gold-primary shrink-0" />
                          <div className="flex flex-col text-left">
                            <span className="tracking-wide text-white font-extrabold leading-tight">{driver.name || 'Conductor'}</span>
                            <span className="text-[9px] text-[#FCEA0D] font-semibold leading-tight">{vLabel}</span>
                          </div>
                          <span className="px-1.5 py-0.5 rounded-md bg-emerald-950/80 border border-emerald-500/40 text-[9px] font-bold text-emerald-400 flex items-center gap-1 ml-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                            <span>En línea</span>
                          </span>
                        </div>
                      </Popup>
                    )}
                  </Marker>
                );
              })}
          </>
        )}
      </MapContainer>

      {/* Lluvia con nubes y relámpagos cuando está lloviendo */}
      <RainStormOverlay enabled={surge.raining} />

      {/* Fuegos artificiales: SOLO una única ráfaga breve al alejar el zoom hacia el cielo */}
      {skyBurstKey > 0 && currentZoom <= 12 && (
        <FireworksCanvas key={skyBurstKey} density="map" oneShot className="z-[415] opacity-90" />
      )}
    </div>
  );
}
