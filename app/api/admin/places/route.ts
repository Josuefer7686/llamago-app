import { NextRequest, NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { deletePlace, listPlaces, savePlace } from '@/lib/placesServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  return NextResponse.json({ ok: true, places: await listPlaces(false) });
}

export async function POST(req: NextRequest) {
  if (!isAdminRequest(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  if (body?.action === 'delete') return NextResponse.json({ ok: await deletePlace(String(body.id || '')) });
  if (body?.action === 'save') {
    const r = await savePlace(body.place || {});
    return NextResponse.json(r, { status: r.ok ? 200 : 400 });
  }
  return NextResponse.json({ ok: false, error: 'Acción no válida' }, { status: 400 });
}
