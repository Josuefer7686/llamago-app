import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'LlamaGO Negocios',
  description: 'Administra tu restaurante o tienda en LlamaGO. Pedidos en vivo y menú fácil.',
  manifest: '/manifest-negocios.json',
  robots: { index: false, follow: false },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'LlamaGO Negocios',
  },
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { url: '/logo.png', type: 'image/png' },
    ],
    apple: [{ url: '/icon-180.png', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport: Viewport = {
  themeColor: '#0B0B0D',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default async function RestaurantLayout({ children }: { children: React.ReactNode }) {
  const ua = ((await headers()).get('user-agent') || '').toLowerCase();
  const isAndroidBrowser = ua.includes('android') && !ua.startsWith('dart/');
  if (isAndroidBrowser) {
    redirect('/descargar-restaurantes');
  }

  return (
    <div
      className="fixed inset-0 overflow-hidden bg-[#060608] text-[#F5F5F5] antialiased"
      style={{
        overscrollBehavior: 'none',
        WebkitTapHighlightColor: 'transparent',
      }}
    >
      {children}
    </div>
  );
}
