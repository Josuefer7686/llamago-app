import { NextResponse } from 'next/server';
import { readWeatherMode } from '@/lib/weatherServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Público y sin datos personales: ¿el admin forzó lluvia o "no llueve"? */
export async function GET() {
  try {
    return NextResponse.json(await readWeatherMode(), {
      headers: { 'Cache-Control': 'public, s-maxage=15, stale-while-revalidate=30' },
    });
  } catch {
    return NextResponse.json({ mode: 'auto', untilMs: null, christmasMode: true });
  }
}
