import { NextRequest, NextResponse } from 'next/server';

export const config = {
  matcher: ['/api/:path*'],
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
