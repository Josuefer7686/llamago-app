'use client';

import { useEffect, useState } from 'react';
import { Briefcase, Flame, Home, MapPin, Star } from 'lucide-react';
import { haptics } from '@/utils/haptics';
import { useRegion } from '@/hooks/useRegion';

export interface TopDestination {
  name: string;
  lat: number;
  lng: number;
  count: number;
  address?: string;
  isCustom?: boolean;
}

interface StoredSavedPlace {
  id: string;
  label: string;
  address: string;
  kind: 'home' | 'work' | 'other';
  lat?: number;
  lng?: number;
}

const PLACES_KEY = 'llamago_saved_places_v1';

function readSavedPlaces(): StoredSavedPlace[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PLACES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function TopDestinationsStrip({
  onSelect,
}: {
  onSelect: (place: TopDestination) => void;
}) {
  const regionNow = useRegion();
  const [places, setPlaces] = useState<TopDestination[]>([]);
  const [savedPlaces, setSavedPlaces] = useState<StoredSavedPlace[]>(() => readSavedPlaces());

  useEffect(() => {
    let active = true;
    fetch('/api/places/top')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active || !d?.ok || !Array.isArray(d.places)) return;
        setPlaces(d.places);
      })
      .catch(() => {});

    const refreshSaved = () => setSavedPlaces(readSavedPlaces());
    window.addEventListener('llamago:saved-places-updated', refreshSaved);
    window.addEventListener('storage', refreshSaved);

    return () => {
      active = false;
      window.removeEventListener('llamago:saved-places-updated', refreshSaved);
      window.removeEventListener('storage', refreshSaved);
    };
  }, []);

  if (places.length === 0 && savedPlaces.length === 0) return null;

  return (
    <div
      className="pointer-events-auto w-full rounded-[22px] border border-white/[0.14] bg-[#0B0C0A]/75 px-3 py-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.48)] backdrop-blur-2xl"
      style={{ WebkitBackdropFilter: 'blur(24px) saturate(180%)', backdropFilter: 'blur(24px) saturate(180%)' }}
    >
      {savedPlaces.length > 0 && (
        <div className={places.length > 0 ? 'mb-2.5 border-b border-white/[0.08] pb-2.5' : ''}>
          <div className="mb-1.5 flex items-center gap-1.5 px-0.5">
            <Star className="h-3.5 w-3.5 fill-gold-primary text-gold-primary" />
            <span className="text-[11px] font-extrabold tracking-tight text-white/90">
              Mis lugares guardados
            </span>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-0.5 no-scrollbar">
            {savedPlaces.map((sp) => {
              const Icon = sp.kind === 'home' ? Home : sp.kind === 'work' ? Briefcase : MapPin;
              const hasCoords = typeof sp.lat === 'number' && typeof sp.lng === 'number';
              return (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => {
                    haptics.selection();
                    onSelect({
                      name: sp.label,
                      address: sp.address,
                      lat: hasCoords ? (sp.lat as number) : regionNow.center.lat,
                      lng: hasCoords ? (sp.lng as number) : regionNow.center.lng,
                      count: 1,
                      isCustom: !hasCoords,
                    });
                  }}
                  className="inline-flex shrink-0 touch-manipulation items-center gap-1.5 rounded-full border border-gold-primary/35 bg-gold-primary/[0.12] px-3 py-1.5 text-[12px] font-extrabold text-white transition active:scale-95"
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 text-gold-primary" />
                  <span className="max-w-[140px] truncate">{sp.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {places.length > 0 && (
        <div>
          <div className="mb-1.5 flex items-center gap-1.5 px-0.5">
            <Flame className="h-3.5 w-3.5 text-gold-primary" />
            <span className="text-[11px] font-extrabold tracking-tight text-white/85">
              Destinos más pedidos
            </span>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-0.5 no-scrollbar">
            {places.map((p) => (
              <button
                key={`${p.name}-${p.lat}`}
                type="button"
                onClick={() => {
                  haptics.selection();
                  onSelect(p);
                }}
                className="inline-flex shrink-0 touch-manipulation items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.08] px-3 py-1.5 text-[12px] font-bold text-white shadow-sm transition active:scale-95 active:border-gold-primary/60"
              >
                <MapPin className="h-3.5 w-3.5 shrink-0 text-gold-primary" />
                <span className="max-w-[155px] truncate">{p.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
