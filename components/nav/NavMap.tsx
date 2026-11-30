'use client';

import { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, Polyline, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import type { NavRoute } from '@/lib/nav/router';

type P = { lat: number; lng: number };

const meIcon = (heading: number | null) =>
  L.divIcon({
    className: '',
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    html: `<div style="width:44px;height:44px;display:grid;place-items:center;transform:rotate(${heading ?? 0}deg);transition:transform .4s ease-out">
      <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="17" fill="rgba(255,198,26,.22)"/>
        ${heading == null
          ? '<circle cx="20" cy="20" r="9" fill="#FFC61A" stroke="#05080B" stroke-width="3"/>'
          : '<path d="M20 5 L31 31 L20 25 L9 31 Z" fill="#FFC61A" stroke="#05080B" stroke-width="2.5" stroke-linejoin="round"/>'}
      </svg></div>`,
  });

const destIcon = L.divIcon({
  className: '',
  iconSize: [34, 44],
  iconAnchor: [17, 42],
  html: `<svg width="34" height="44" viewBox="0 0 34 44" aria-hidden="true"><path d="M17 2C8.7 2 2 8.6 2 16.8 2 28 17 42 17 42s15-14 15-25.2C32 8.6 25.3 2 17 2Z" fill="#22c55e" stroke="#05080B" stroke-width="2.5"/><circle cx="17" cy="16.5" r="5.5" fill="#05080B"/></svg>`,
});

function Follow({ pos, follow, overviewKey, route, onUserMove }: { pos: P | null; follow: boolean; overviewKey: number; route: NavRoute | null; onUserMove: () => void }) {
  const map = useMap();
  const first = useRef(true);
  useMapEvents({ dragstart: onUserMove });
  useEffect(() => {
    if (!follow || !pos) return;
    map.setView([pos.lat, pos.lng], Math.max(map.getZoom(), 17), { animate: !first.current });
    first.current = false;
  }, [pos, follow, map]);
  useEffect(() => {
    if (!overviewKey || !route) return;
    map.fitBounds(L.latLngBounds(route.coords), { padding: [40, 40], paddingTopLeft: [40, 170], paddingBottomRight: [40, 150] });
    // solo cuando se pide la vista general
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overviewKey]);
  return null;
}

export default function NavMap({
  pos, heading, route, along, alongIdx, target, follow, overviewKey, onUserMove,
}: {
  pos: P | null; heading: number | null; route: NavRoute | null; along: number; alongIdx: number;
  target: P; follow: boolean; overviewKey: number; onUserMove: () => void;
}) {
  const center = pos ?? target;
  const icon = useMemo(() => meIcon(heading), [heading]);

  // parte recorrida (gris) y parte que falta (dorada), cortadas donde va el conductor
  const [done, left] = useMemo(() => {
    if (!route) return [[], []] as [[number, number][], [number, number][]];
    const i = Math.min(alongIdx, route.coords.length - 2);
    const a = route.coords[i], b = route.coords[i + 1];
    const seg = route.cum[i + 1] - route.cum[i] || 1;
    const f = Math.max(0, Math.min(1, (along - route.cum[i]) / seg));
    const cut: [number, number] = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    return [[...route.coords.slice(0, i + 1), cut], [cut, ...route.coords.slice(i + 1)]];
  }, [route, along, alongIdx]);

  return (
    <MapContainer center={[center.lat, center.lng]} zoom={17} zoomControl={false} attributionControl={false} className="h-full w-full" style={{ background: '#0b1116' }}>
      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} />
      {done.length > 1 && <Polyline positions={done} pathOptions={{ color: '#6b7280', weight: 7, opacity: 0.6 }} />}
      {left.length > 1 && (
        <>
          <Polyline positions={left} pathOptions={{ color: '#05080B', weight: 11, opacity: 0.75, lineCap: 'round', lineJoin: 'round' }} />
          <Polyline positions={left} pathOptions={{ color: '#FFC61A', weight: 7, opacity: 1, lineCap: 'round', lineJoin: 'round' }} />
        </>
      )}
      {route && <Polyline positions={[route.coords[route.coords.length - 1], [target.lat, target.lng]]} pathOptions={{ color: '#22c55e', weight: 3, dashArray: '4 7' }} />}
      <Marker position={[target.lat, target.lng]} icon={destIcon} />
      {pos && <Marker position={[pos.lat, pos.lng]} icon={icon} zIndexOffset={1000} />}
      <Follow pos={pos} follow={follow} overviewKey={overviewKey} route={route} onUserMove={onUserMove} />
    </MapContainer>
  );
}
