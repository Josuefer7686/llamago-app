'use client';

import { Circle, MapContainer, TileLayer, Tooltip } from 'react-leaflet';
import type { Hotspot } from '@/lib/hotspots';

const color = (heat: number) => (heat >= 70 ? '#F97316' : heat >= 40 ? '#F59E0B' : '#FCEA0D');

/** Mapa de calor simple: un círculo por zona, más grande y más rojo cuanto más caliente. */
export default function DemandMap({ hotspots }: { hotspots: Hotspot[] }) {
  return (
    <MapContainer center={[-11.0061, -66.0747]} zoom={14} minZoom={11} maxZoom={18} className="h-full w-full">
      <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      {hotspots.map((h, i) => (
        <Circle key={h.id} center={[h.lat, h.lng]} radius={120 + h.heat * 2.2}
          pathOptions={{ color: color(h.heat), weight: 1.5, fillColor: color(h.heat), fillOpacity: 0.15 + h.heat / 300 }}>
          <Tooltip direction="top">{`#${i + 1} ${h.name || 'Zona'} · ${h.total} pedidos`}</Tooltip>
        </Circle>
      ))}
    </MapContainer>
  );
}
