import { NextRequest, NextResponse } from 'next/server';
import { readFares } from '@/lib/faresServer';
import { DEFAULT_FARES_BY_REGION } from '@/lib/fares';
import type { RegionId } from '@/lib/regions';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Público y sin datos personales: las tarifas que el dueño dejó en /admin → Tarifas. */
export async function GET(req: NextRequest) {
  const region: RegionId = req.nextUrl.searchParams.get('region') === 'SANTA_CRUZ' ? 'SANTA_CRUZ' : 'RIBERALTA';
  try {
    // sin caché de navegador ni de CDN: si el dueño cambia una tarifa, el teléfono recibe la nueva en la siguiente consulta
    return NextResponse.json(await readFares(false, region), {
      headers: { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=300' },
    });
  } catch {
    return NextResponse.json(DEFAULT_FARES_BY_REGION[region]);
  }
}
