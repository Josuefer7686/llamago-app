'use client';

import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Clock, Home, Megaphone, Package, Store } from 'lucide-react';
import { AdsTab } from './AdsTab';
import { AuthScreens } from './AuthScreens';
import { BusinessTab } from './BusinessTab';
import { EarningsTab } from './EarningsTab';
import { HomeTab } from './HomeTab';
import { ProductsTab } from './ProductsTab';
import { Wizard } from './Wizard';
import { AuthError, BigButton, portalApi, type PortalItem, type PortalRestaurant } from './ui';

type Tab = 'home' | 'products' | 'earnings' | 'ads' | 'business';
const TABS: { id: Tab; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Inicio', icon: Home },
  { id: 'products', label: 'Productos', icon: Package },
  { id: 'earnings', label: 'Ganancias', icon: BarChart3 },
  { id: 'ads', label: 'Publicidad', icon: Megaphone },
  { id: 'business', label: 'Mi negocio', icon: Store },
];

interface Data { owner: { name: string; phone: string }; restaurant: PortalRestaurant; items: PortalItem[] }

/** Portal de negocios: entrar/registrarse → registro paso a paso → espera → panel del negocio. */
export function RestaurantPortal() {
  const [state, setState] = useState<'loading' | 'out' | 'in'>('loading');
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<Tab>('home');
  const [loadErr, setLoadErr] = useState(false);

  const load = useCallback(async () => {
    try {
      const j = await portalApi('/api/restaurant/me');
      if (j.ok) { setData(j); setState('in'); setLoadErr(false); } else setLoadErr(true);
    } catch (e) {
      if (e instanceof AuthError) { setData(null); setState('out'); } else setLoadErr(true);
    }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- comprobar la sesión al abrir
  useEffect(() => { void load(); }, [load]);
  const authLost = useCallback(() => { setData(null); setState('out'); }, []);

  if (state === 'loading') {
    return <div className="grid min-h-[60vh] place-items-center text-[17px] text-text-secondary">{loadErr ? (
      <div className="space-y-3 text-center"><p>No pudimos conectar. Revisa tu internet.</p><BigButton onClick={load}>Reintentar</BigButton></div>
    ) : 'Cargando…'}</div>;
  }
  if (state === 'out' || !data) return <AuthScreens onDone={load} />;

  const r = data.restaurant;
  const status = r.status || 'APPROVED';

  if (status === 'DRAFT' || status === 'REJECTED') {
    return <Wizard key={status} restaurant={r} items={data.items} onChanged={load} onSubmitted={load} />;
  }

  if (status === 'PENDING') {
    return (
      <div className="space-y-6 pt-8 text-center">
        <div className="mx-auto grid h-24 w-24 place-items-center rounded-full bg-gold-primary/15 text-gold-primary"><Clock className="h-12 w-12" aria-hidden /></div>
        <h1 className="font-display text-3xl font-bold text-white">¡Gracias, {data.owner.name.split(' ')[0]}!</h1>
        <p className="mx-auto max-w-sm text-[18px] text-white/90"><b className="text-gold-light">{r.name}</b> estará publicado próximamente en LlamaGO.</p>
        <p className="mx-auto max-w-sm text-[16px] text-text-secondary">Estamos preparando todo. Cuando esté listo, entra con tu celular y verás aquí tu panel para recibir pedidos.</p>
        <div className="mx-auto max-w-sm space-y-3 pt-2">
          <BigButton tone="ghost" onClick={load}>Revisar si ya está listo</BigButton>
          <BigButton tone="danger" onClick={async () => { await portalApi('/api/restaurant/auth', { action: 'logout' }); authLost(); }}>Cerrar sesión</BigButton>
        </div>
      </div>
    );
  }

  return (
    <div className="pb-28">
      <header className="mb-6 flex items-center gap-3">
        {r.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={r.logoUrl} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
        ) : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-gold-primary/15 text-gold-primary"><Store className="h-6 w-6" /></span>}
        <div className="min-w-0">
          <p className="truncate font-display text-xl font-bold text-white">{r.name}</p>
          <p className={`text-sm font-semibold ${r.open ? 'text-emerald-300' : 'text-text-secondary'}`}>{r.open ? '● Abierto' : '○ Cerrado'}</p>
        </div>
      </header>

      {tab === 'home' && <HomeTab restaurant={r} onChanged={load} onAuthLost={authLost} />}
      {tab === 'products' && <ProductsTab restaurant={r} items={data.items} onChanged={load} />}
      {tab === 'earnings' && <EarningsTab onAuthLost={authLost} />}
      {tab === 'ads' && <AdsTab restaurant={r} />}
      {tab === 'business' && <BusinessTab restaurant={r} ownerPhone={data.owner.phone} onChanged={load} onLogout={authLost} />}

      <nav aria-label="Secciones" className="fixed inset-x-0 bottom-0 z-20 border-t border-white/10 bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex max-w-xl">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => { setTab(id); window.scrollTo?.(0, 0); }} aria-current={tab === id ? 'page' : undefined}
              className={`flex h-[68px] flex-1 flex-col items-center justify-center gap-1 text-[12px] font-semibold ${tab === id ? 'text-gold-primary' : 'text-white/60'}`}>
              <Icon className="h-6 w-6" aria-hidden /> {label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
