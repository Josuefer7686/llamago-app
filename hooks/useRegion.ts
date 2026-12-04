'use client';

import { useAppStore } from '@/store/useAppStore';
import { regionOf, type Region } from '@/lib/regions';

/** Región en la que está el teléfono (Riberalta o Santa Cruz), detectada por GPS. */
export function useRegion(): Region {
  return regionOf(useAppStore((s) => s.regionId));
}
