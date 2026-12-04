import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'LlamaGO · Vende con nosotros',
  description: 'Registra tu restaurante, tienda, farmacia o licorería en LlamaGO. Gratis.',
  robots: { index: false, follow: false },
};

// Portal de negocios: pantalla propia con desplazamiento, pensada para celular (y sirve en computadora).
export default function RestaurantLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 select-text overflow-y-auto bg-background text-white">
      <main className="mx-auto min-h-full w-full max-w-xl px-5 pb-10 pt-[max(1.25rem,env(safe-area-inset-top))]">{children}</main>
    </div>
  );
}
