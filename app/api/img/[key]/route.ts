import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';

export const runtime = 'nodejs';

/** Sirve una foto de negocio guardada en `restaurant_images`. La dirección lleva `?v=` y cambia con cada foto nueva. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ key: string }> }) {
  const { key } = await ctx.params;
  if (!/^[A-Za-z0-9_-]{3,140}$/.test(key)) return new NextResponse(null, { status: 404 });
  const db = getAdminDb();
  if (!db) return new NextResponse(null, { status: 503 });
  const d = (await db.collection('restaurant_images').doc(key).get()).data();
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(String(d?.data || ''));
  if (!m) return new NextResponse(null, { status: 404 });
  const body = Buffer.from(m[2], 'base64');
  return new NextResponse(body, {
    headers: {
      'Content-Type': m[1],
      'Content-Length': String(body.length),
      'Cache-Control': req.nextUrl.searchParams.get('v') ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
    },
  });
}
