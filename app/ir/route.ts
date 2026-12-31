import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=bo.llamago.app';
const PWA_URL = 'https://llamago-bo.web.app/';

/**
 * Enlace inteligente para carteles y QR físicos (`/ir`):
 * - Android  -> abre directo Google Play Store (`bo.llamago.app`).
 * - iPhone / iPad -> abre directo el PWA de LlamaGO en Safari.
 * - Otros / PC -> abre el PWA de LlamaGO.
 *
 * Ventaja: si en el futuro LlamaGO sale en App Store (iOS), basta cambiar
 * `PWA_URL` por el enlace de App Store sin reimprimir ningún cartel.
 */
export function GET(req: NextRequest) {
  const ua = (req.headers.get('user-agent') || '').toLowerCase();
  const isAndroid = ua.includes('android');
  const destination = isAndroid ? PLAY_STORE_URL : PWA_URL;

  const res = NextResponse.redirect(destination, { status: 302 });
  res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.headers.set('Vary', 'User-Agent');
  return res;
}
