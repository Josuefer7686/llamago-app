import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'LlamaGO Negocios — Interfaz',
  description: 'Vista previa interactiva de la interfaz LlamaGO Negocios para restaurantes y tiendas.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#0B0B0D',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function NegociosUiLayout({ children }: { children: React.ReactNode }) {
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
