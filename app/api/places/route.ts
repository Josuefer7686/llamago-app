import { NextResponse } from 'next/server';
import { listPlaces } from '@/lib/placesServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Lugares públicos (nombre y punto en el mapa) para los buscadores de la app. */
export async function GET() {
  try {
    const places = (await listPlaces(true)).map(({ id, name, category, kind, source, rank, address, lat, lng, aliases }) => ({ id, name, category, kind, source, rank, address, lat, lng, aliases }));
    return NextResponse.json({ places }, { headers: { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=3600' } });
  } catch {
    return NextResponse.json({ places: [] });
  }
}
