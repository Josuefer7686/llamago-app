import { NextResponse } from 'next/server';
import { readFares } from '@/lib/faresServer';
import { DEFAULT_FARES } from '@/lib/fares';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Público y sin datos personales: las tarifas que el dueño dejó en /admin → Tarifas. */
export async function GET() {
  try {
    return NextResponse.json(await readFares(), { headers: { 'Cache-Control': 'public, s-maxage=20' } });
  } catch {
    return NextResponse.json(DEFAULT_FARES);
  }
}
