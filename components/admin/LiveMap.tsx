'use client';

import { useEffect } from 'react';
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from 'react-leaflet';

export interface LivePerson {
  id: string; role: 'DRIVER' | 'PASSENGER'; name: string; vehicle: string; working: boolean;
  lat: number | null; lng: number | null; at: number;
}

function Fit({ center }: { center: [number, number] }) {
  const map = useMap();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- solo recentra al cambiar de ciudad
  useEffect(() => { map.setView(center, 13); }, [center[0], center[1]]);
  return null;
}

/** Puntos de conductores (dorado) y pasajeros (azul) con su nombre. Solo se ven, no se pueden tocar para pedir nada. */
export default function LiveMap({ people, center }: { people: LivePerson[]; center: [number, number] }) {
  return (
    <div className="relative h-full w-full [&_.leaflet-overlay-pane_path]:transition-all [&_.leaflet-overlay-pane_path]:duration-700 [&_.leaflet-tooltip-pane_.leaflet-tooltip]:transition-transform [&_.leaflet-tooltip-pane_.leaflet-tooltip]:duration-700">
    <MapContainer center={center} zoom={13} minZoom={8} maxZoom={18} className="h-full w-full">
      <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Fit center={center} />
      {people.filter((p) => p.lat != null && p.lng != null).map((p) => {
        const driver = p.role === 'DRIVER';
        const c = driver ? '#F59E0B' : '#3B82F6';
        return (
          <CircleMarker key={p.id} center={[p.lat as number, p.lng as number]} radius={driver ? 9 : 7}
            pathOptions={{ color: '#fff', weight: 2, fillColor: c, fillOpacity: driver && !p.working ? 0.45 : 0.95 }}>
            <Tooltip permanent direction="top" offset={[0, -8]} opacity={0.95}>
              {`${driver ? '🛵' : '🙋'} ${p.name}`}
            </Tooltip>
          </CircleMarker>
        );
      })}
    </MapContainer>
    </div>
  );
}
