'use client';

import { useEffect } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';

const pin = new L.DivIcon({
  html: '<div style="width:28px;height:28px;background:#0C0C0C;border:3px solid #FCEA0D;border-radius:50%;display:flex;align-items:center;justify-content:center;box-shadow:0 0 14px rgba(252,234,13,.7)"><div style="width:9px;height:9px;background:#FCEA0D;border-radius:50%"></div></div>',
  className: '', iconSize: [28, 28], iconAnchor: [14, 14],
});

const CENTER: [number, number] = [-11.0061, -66.0747];

function Clicks({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

function Follow({ point }: { point: { lat: number; lng: number } | null }) {
  const map = useMap();
  useEffect(() => { if (point) map.panTo([point.lat, point.lng]); }, [point, map]);
  return null;
}

/** Mapa para marcar un lugar: toca el mapa o arrastra el punto. */
export default function PlacePickerMap({ value, onChange }: { value: { lat: number; lng: number } | null; onChange: (lat: number, lng: number) => void }) {
  return (
    <MapContainer center={value ? [value.lat, value.lng] : CENTER} zoom={value ? 17 : 15} minZoom={11} maxZoom={19} className="h-full w-full" zoomControl>
      <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} />
      <Clicks onPick={onChange} />
      <Follow point={value} />
      {value && (
        <Marker
          position={[value.lat, value.lng]} icon={pin} draggable
          eventHandlers={{ dragend: (e) => { const p = (e.target as L.Marker).getLatLng(); onChange(p.lat, p.lng); } }}
        />
      )}
    </MapContainer>
  );
}
