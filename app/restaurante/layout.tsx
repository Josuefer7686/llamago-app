import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'LlamaGO Negocios',
  description: 'Administra tu restaurante o tienda en LlamaGO. Pedidos en vivo y menú fácil.',
  robots: { index: false, follow: false },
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

export default function RestaurantLayout({ children }: { children: React.ReactNode }) {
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
