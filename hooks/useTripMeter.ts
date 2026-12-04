'use client';

import { useEffect, useRef, useState } from 'react';
import { meterPrice, type MeterTariff } from '@/lib/fares';
import { apiService } from '@/services/apiService';
import { calculateDistanceMeters } from '@/utils/geo';

const MAX_ACCURACY_M = 40;     // lecturas peores que esto se ignoran
const MIN_STEP_M = 12;         // tramos menores son temblor del GPS (se acumulan hasta superar esto)
const MAX_SPEED_KMH = 130;     // saltos imposibles del GPS no suman
const SEND_EVERY_MS = 10_000;  // el pasajero ve el taxímetro con ≤10 s de atraso
const SEND_EVERY_KM = 0.1;

const key = (rideId: string) => `llamago_meter_${rideId}`;

/**
 * Taxímetro del CONDUCTOR: suma los km reales con su GPS mientras el viaje está en curso,
 * los guarda en el teléfono (sobrevive a recargar la app) y los manda al viaje para que el pasajero los vea.
 */
export function useTripMeter(rideId: string | undefined, meter: MeterTariff | undefined, active: boolean, serverKm = 0, extra = 0) {
  const [km, setKm] = useState(serverKm);
  const total = useRef(serverKm);
  const initialKm = useRef(serverKm);
  // La tarifa llega en cada foto del viaje como objeto nuevo: se compara por contenido para no reiniciar el GPS
  const mKey = meter ? `${meter.start}|${meter.perKm}|${meter.min}|${meter.surge}` : '';
  const meterRef = useRef(meter);
  const extraRef = useRef(extra);
  useEffect(() => { extraRef.current = extra; });
  useEffect(() => { meterRef.current = meter; });
  const last = useRef<{ lat: number; lng: number; t: number } | null>(null);
  const sent = useRef({ km: serverKm, at: 0 });

  useEffect(() => {
    const m = meterRef.current;
    if (!active || !rideId || !m || typeof navigator === 'undefined' || !navigator.geolocation) return;
    let saved = 0;
    try { saved = Number(localStorage.getItem(key(rideId))) || 0; } catch { /* sin almacenamiento */ }
    total.current = Math.max(total.current, saved, initialKm.current);
    setKm(total.current);
    last.current = null;

    const send = (force = false) => {
      const now = Date.now();
      if (!force && total.current - sent.current.km < SEND_EVERY_KM && now - sent.current.at < SEND_EVERY_MS) return;
      sent.current = { km: total.current, at: now };
      void apiService.updateRideMeter(rideId, total.current, meterPrice(m, total.current, extraRef.current));
    };

    const id = navigator.geolocation.watchPosition(
      (pos) => {
        if (pos.coords.accuracy > MAX_ACCURACY_M) return;
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, t: pos.timestamp || Date.now() };
        const prev = last.current;
        if (!prev) { last.current = p; return; }
        const d = calculateDistanceMeters(prev.lat, prev.lng, p.lat, p.lng);
        if (d < Math.max(MIN_STEP_M, pos.coords.accuracy * 0.6)) return; // todavía no se movió de verdad
        const secs = Math.max(1, (p.t - prev.t) / 1000);
        last.current = p;
        if ((d / secs) * 3.6 > MAX_SPEED_KMH) return; // salto del GPS
        total.current += d / 1000;
        setKm(total.current);
        try { localStorage.setItem(key(rideId), String(total.current)); } catch { /* ok */ }
        send();
      },
      () => { /* sin GPS un rato: sigue con lo acumulado */ },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
    const tick = setInterval(() => send(), SEND_EVERY_MS);
    return () => { navigator.geolocation.clearWatch(id); clearInterval(tick); send(true); };
  }, [active, rideId, mKey]);

  /** Deshacer "Iniciar viaje": vuelve el contador a 0 (lo ya medido se descarta). */
  const reset = () => {
    total.current = 0; initialKm.current = 0; sent.current = { km: 0, at: 0 }; last.current = null;
    setKm(0);
    if (rideId) clearTripMeter(rideId);
  };

  return { km, price: meter ? meterPrice(meter, km, extra) : null, reset };
}

/** Al terminar: borra lo guardado en el teléfono. */
export const clearTripMeter = (rideId: string) => { try { localStorage.removeItem(key(rideId)); } catch { /* ok */ } };
