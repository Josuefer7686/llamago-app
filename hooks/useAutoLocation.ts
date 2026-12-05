'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAppStore, LocationPoint } from '@/store/useAppStore';

export function useAutoLocation() {
  const { currentLocation, setCurrentLocation, gpsPermission, setGpsPermission, triggerMapRecenter } = useAppStore();
  const [isRequesting, setIsRequesting] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [showPermissionModal, setShowPermissionModal] = useState(false);
  const [locationErrorCode, setLocationErrorCode] = useState<'denied' | 'unavailable' | 'timeout' | null>(null);

  const requestLocation = useCallback(() => {
    if (typeof window === 'undefined') return;

    setIsRequesting(true);
    setLocationError(null);

    // If we already have a location, immediately trigger recenter so user gets instant visual feedback
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('llamago:recenter_map'));
    }
    triggerMapRecenter();

    if (!('geolocation' in navigator)) {
      setGpsPermission('denied');
      setLocationError('Tu navegador no cuenta con soporte para geolocalización GPS.');
      setShowPermissionModal(true);
      setIsRequesting(false);
      return;
    }

    const onOk = (position: GeolocationPosition) => {
      const coords: LocationPoint = {
        lat: position.coords.latitude,
        lng: position.coords.longitude,
        name: 'Mi Ubicación Actual',
        address: 'GPS en Vivo',
      };
      setCurrentLocation(coords);
      triggerMapRecenter();
      window.dispatchEvent(new CustomEvent('llamago:recenter_map', { detail: { lat: coords.lat, lng: coords.lng } }));
      setGpsPermission('granted');
      setLocationError(null);
      setLocationErrorCode(null);
      setShowPermissionModal(false);
      setIsRequesting(false);
    };

    const onFail = (error: GeolocationPositionError) => {
      console.warn('Geolocation acquisition failed:', error.message);
      // Solo es "denegado" si la persona de verdad bloqueó el permiso. Un GPS lento o apagado NO es un permiso denegado.
      setGpsPermission(error.code === error.PERMISSION_DENIED ? 'denied' : 'prompt');
      setLocationErrorCode(error.code === error.PERMISSION_DENIED ? 'denied' : error.code === error.POSITION_UNAVAILABLE ? 'unavailable' : 'timeout');
      setLocationError(
        error.code === error.PERMISSION_DENIED ? 'El permiso de ubicación está bloqueado para LlamaGO.'
        : error.code === error.POSITION_UNAVAILABLE ? 'El GPS de tu teléfono está apagado o sin señal.'
        : 'El GPS tardó demasiado en responder.'
      );
      setShowPermissionModal(true);
      setIsRequesting(false);
    };

    // 1.º intento rápido (red/WiFi o última posición conocida, vale hasta 2 min); si falla, 2.º con GPS preciso y más paciencia.
    navigator.geolocation.getCurrentPosition(
      onOk,
      (e1) => {
        if (e1.code === e1.PERMISSION_DENIED) return onFail(e1);
        navigator.geolocation.getCurrentPosition(onOk, onFail, { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 });
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 120000 }
    );
  }, [setCurrentLocation, setGpsPermission, triggerMapRecenter]);

  // Automatically request GPS as soon as app/component mounts
  useEffect(() => {
    // If we don't have granted GPS permission or haven't acquired coordinates yet
    if (gpsPermission !== 'granted' || !currentLocation || currentLocation.name === 'Plaza Principal (Riberalta)') {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- pedir el GPS al montar es intencional
      requestLocation();
    }
  }, [gpsPermission, currentLocation, requestLocation]);

  return {
    currentLocation,
    isRequesting,
    locationError,
    locationErrorCode,
    showPermissionModal,
    requestLocation,
    closePermissionModal: () => setShowPermissionModal(false),
  };
}
