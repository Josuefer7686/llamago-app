import { NextRequest, NextResponse } from 'next/server';

export const config = {
  // Solo corre en '/' (redirección Android web -> /descargar-apk); ahorra ~95 % de CPU de middleware en Vercel.
  // El bloqueo de APKs viejas (< 13) sigue vigente en firestore.rules (`clientVer >= 13`).
  matcher: ['/'],
};

const MIN_APK_VERSION_CODE = 13;

const OPEN_API_PREFIXES = [
  '/api/app-version',
  '/api/errors',
  '/api/img/',
  '/api/admin/',
  '/api/telegram/',
  '/api/restaurant/',
];

/**
 * Bloquea llamadas desde APKs Flutter viejas (< 1.0.12 / versionCode 13) con 426 Upgrade Required.
 * Solo aplica a peticiones con `User-Agent: Dart/...`; nunca bloquea navegadores ni la Web.
 */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // APIs: bloqueo de APKs viejas (solo Dart)
  if (pathname.startsWith('/api/')) {
    if (OPEN_API_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
      return NextResponse.next();
    }
    const ua = (req.headers.get('user-agent') || '').toLowerCase();
    if (!ua.startsWith('dart/')) {
      return NextResponse.next();
    }
    const ver = Number(req.headers.get('x-app-version') || '0');
    if (!Number.isFinite(ver) || ver < MIN_APK_VERSION_CODE) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Actualiza LlamaGO a la versión 1.0.12 para continuar.',
          upgradeRequired: true,
          minVersionCode: MIN_APK_VERSION_CODE,
        },
        { status: 426 },
      );
    }
    return NextResponse.next();
  }

  // Páginas: los navegadores web Android ven la página de descarga (Google Play).
  // iOS, la app nativa Capacitor (`?app=capacitor` / `LlamaGOApp` / `X-Requested-With: bo.llamago.app`) y escritorio entran directo al PWA.
  const ua = (req.headers.get('user-agent') || '').toLowerCase();
  const xRequestedWith = (req.headers.get('x-requested-with') || '').toLowerCase();
  const isCapacitorQuery = req.nextUrl.searchParams.get('app') === 'capacitor';
  const isNativeApp =
    isCapacitorQuery ||
    xRequestedWith === 'bo.llamago.app' ||
    ua.startsWith('dart/') ||
    ua.includes('llamagoapp') ||
    ua.includes('capacitor');
  const isDevLocal = process.env.NODE_ENV === 'development';
  const isAndroidBrowser = !isDevLocal && ua.includes('android') && !isNativeApp;
  const isExcludedPath =
    pathname.startsWith('/admin') ||
    pathname.startsWith('/restaurante') ||
    pathname.startsWith('/descargar-apk') ||
    pathname.startsWith('/descargar-restaurantes') ||
    pathname.startsWith('/android');
  if (isAndroidBrowser && pathname === '/' && !isExcludedPath) {
    const url = req.nextUrl.clone();
    url.pathname = '/descargar-apk';
    return NextResponse.redirect(url);
  }

  if (isNativeApp) {
    const requestHeaders = new Headers(req.headers);
    requestHeaders.set('x-llamago-native', '1');
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  return NextResponse.next();
}