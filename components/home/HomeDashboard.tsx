'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Bike, ChevronRight, MapPin, Tag, UtensilsCrossed, ShoppingBag, ArrowRight } from 'lucide-react';
import { ChristmasLightsBar, ChristmasSnowOverlay } from '@/components/shared/ChristmasOverlay';
import { useAppStore } from '@/store/useAppStore';
import { deliveryService } from '@/services/deliveryService';
import { setPendingRestaurant, trackClick } from '@/services/adClient';
import { SeenTracker, SponsoredTag, sponsored } from '@/components/delivery/Ads';
import { Photo } from '@/components/delivery/ui';
import { UniversalSearch } from './UniversalSearch';
import { isStore, roadKm, type MenuItem, type Restaurant } from '@/lib/delivery';
import type { DestinationOption } from '@/services/mockData';
import { useSurge } from '@/hooks/useSurge';
import { useRegion } from '@/hooks/useRegion';
import { regionAt } from '@/lib/regions';
import { haptics } from '@/utils/haptics';

interface Props {
  onTaxi: (dest: DestinationOption | null) => void;
  onPickOnMap: () => void;
  onTerminal: () => void;
}

const press = 'touch-manipulation transition-transform duration-150 ease-out active:scale-[0.97]';

export function HomeDashboard({ onTaxi, onTerminal, onPickOnMap }: Props) {
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const here = useAppStore((s) => s.currentLocation);
  const region = useRegion();
  const [allRestaurants, setRestaurants] = useState<Restaurant[]>([]);
  // Solo los negocios de la región donde estás (en Santa Cruz todavía no hay ninguno)
  const restaurants = useMemo(() => allRestaurants.filter((r) => regionAt(r.lat, r.lng) === region.id), [allRestaurants, region.id]);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [slide, setSlide] = useState(0);
  const surge = useSurge();
  const track = useRef<HTMLDivElement>(null);

  useEffect(() => deliveryService.subscribeRestaurants(setRestaurants, () => setRestaurants([])), []);
  useEffect(() => deliveryService.subscribeAllMenu(setMenu, () => setMenu([])), []);

  const openPlace = (id: string, from?: 'home') => {
    haptics.impact();
    if (from) trackClick(id, from);
    setPendingRestaurant(id);
    setActiveTab('DELIVERY');
  };

  const ads = useMemo(() => sponsored(restaurants).slice(0, 5), [restaurants]);
  const slides = ads.length || 1;

  // Pasa sola cada 6 s (si hay más de una)
  useEffect(() => {
    if (slides < 2) return;
    const t = setInterval(() => {
      const el = track.current;
      if (!el) return;
      const next = (Math.round(el.scrollLeft / el.clientWidth) + 1) % slides;
      el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' });
    }, 6000);
    return () => clearInterval(t);
  }, [slides]);

  // Restaurantes y tiendas van en bloques separados, cada uno con su nombre
  const nearbyBy = useMemo(() => {
    const all = restaurants.filter((r) => r.active !== false && r.open);
    if (here) all.sort((a, b) => roadKm(here, a) - roadKm(here, b));
    return [
      { key: 'food', title: 'Restaurantes cercanos', list: all.filter((r) => !isStore(r)).slice(0, 6) },
      { key: 'stores', title: 'Tiendas cercanas', list: all.filter((r) => isStore(r)).slice(0, 6) },
    ].filter((g) => g.list.length > 0);
  }, [restaurants, here]);

  const services = [
    { label: 'Taxi', sub: surge.raining ? 'Lluvia: tarifa con recargo' : surge.night ? 'Tarifa nocturna activa' : 'Muévete por la ciudad', icon: Bike, christmasImg: '/christmas/icon-taxi-navidad.png', go: () => { haptics.impact(); onTaxi(null); } },
    { label: 'Delivery', sub: 'Comida de tus restaurantes favoritos', icon: UtensilsCrossed, christmasImg: '/christmas/icon-delivery-navidad.png', go: () => { haptics.impact(); setActiveTab('DELIVERY'); } },
    { label: 'Mandados', sub: 'Compras y favores', icon: ShoppingBag, christmasImg: '/christmas/icon-mandados-navidad.png', go: () => { haptics.impact(); onTerminal(); } },
  ];

  return (
    <div className="relative h-full overflow-y-auto overscroll-contain bg-background">
      <ChristmasLightsBar enabled={surge.christmasMode} />
      <ChristmasSnowOverlay enabled={surge.christmasMode} />
      <div className="mx-auto w-full max-w-[430px] space-y-5 px-4 pb-8 pt-[max(1rem,env(safe-area-inset-top))]">
        <header className="flex items-center justify-between gap-3">
          <div className="rounded-2xl bg-gold-primary px-3 py-1.5 shadow-[0_8px_20px_-8px_rgba(252,234,13,0.6)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={surge.christmasMode ? '/logo-wide-dark-navidad.png' : '/logo-wide-dark.png'} alt="LlamaGO: pide, viaja y disfruta" className="h-12 w-auto object-contain" />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" aria-label="Notificaciones y mensajes" onClick={() => { haptics.selection(); setActiveTab('MESSAGES'); }} className={`grid h-11 w-11 place-items-center rounded-full border border-white/10 bg-surface ${press}`}>
              <Bell className="h-5 w-5" />
            </button>
            <span className="flex h-11 items-center gap-1.5 rounded-full border border-white/10 bg-surface px-3.5 text-sm font-semibold">
              <MapPin className="h-4 w-4 text-gold-primary" aria-hidden />{region.name}
            </span>
          </div>
        </header>

        <UniversalSearch
          restaurants={restaurants}
          menu={menu}
          onTaxi={onTaxi}
          onPlace={(id) => openPlace(id)}
          onPickOnMap={onPickOnMap}
        />

        <div className="grid gap-2.5" style={{ gridTemplateColumns: `repeat(${services.length}, minmax(0, 1fr))` }}>
          {services.map(({ label, sub, icon: Icon, christmasImg, go }) => (
            <button key={label} type="button" onClick={go} className={`flex min-h-[132px] flex-col rounded-2xl border ${surge.christmasMode ? 'border-gold-primary/35 shadow-[0_0_16px_rgba(239,68,68,0.12)]' : 'border-white/10'} bg-surface p-3 text-left ${press}`}>
              {surge.christmasMode ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={christmasImg} alt="" className="h-10 w-10 object-contain" />
              ) : (
                <Icon className="h-8 w-8 text-gold-primary" aria-hidden />
              )}
              <span className="mt-2 font-display text-[17px] font-extrabold leading-tight">{label}</span>
              <span className="mt-0.5 line-clamp-3 text-xs leading-snug text-text-secondary">{sub}</span>
              <span className="mt-auto grid h-7 w-7 place-items-center self-end rounded-full bg-gold-primary/15 text-gold-primary"><ChevronRight className="h-4 w-4" aria-hidden /></span>
            </button>
          ))}
        </div>

        {/* Carrusel: restaurantes que pagaron su plan */}
        <section aria-label="Destacados" className="-mx-4">
          <div
            ref={track}
            onScroll={(e) => setSlide(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
            className="flex snap-x snap-mandatory overflow-x-auto px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {ads.length ? ads.map((r) => (
              <div key={r.id} className="w-full shrink-0 snap-center px-4">
                <button type="button" onClick={() => openPlace(r.id, 'home')} className={`relative block h-[170px] w-full overflow-hidden rounded-3xl border border-gold-primary/25 text-left ${press}`}>
                  <SeenTracker restaurantId={r.id} slot="home" />
                  <Photo src={r.coverUrl} className="absolute inset-0 h-full w-full" />
                  <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/55 to-black/10" />
                  <SponsoredTag className="absolute left-4 top-4" />
                  <div className="absolute inset-y-0 left-0 flex w-[68%] flex-col justify-end gap-1 p-4">
                    <p title={r.name} className="line-clamp-2 font-display text-2xl font-extrabold leading-tight [overflow-wrap:anywhere]">{r.name}</p>
                    <p className="line-clamp-2 text-sm leading-snug text-white/80 [overflow-wrap:anywhere]">{r.adHeadline || r.description}</p>
                    <span className="mt-2 inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded-full bg-gold-primary px-4 py-2 font-display text-sm font-extrabold text-background">Pide por Delivery <ArrowRight className="h-4 w-4" aria-hidden /></span>
                  </div>
                </button>
              </div>
            )) : (
              <div className="w-full shrink-0 px-4">
                <button type="button" onClick={() => { haptics.impact(); setActiveTab('DELIVERY'); }} className={`relative flex h-[170px] w-full flex-col justify-end overflow-hidden rounded-3xl border border-gold-primary/25 bg-gradient-to-br from-[#2a2605] to-surface p-4 text-left ${press}`}>
                  <UtensilsCrossed className="absolute right-5 top-5 h-20 w-20 text-gold-primary/20" aria-hidden />
                  <p className="font-display text-2xl font-extrabold leading-tight">Pide comida y compras</p>
                  <p className="text-sm text-white/70">De los negocios de Riberalta, a tu puerta</p>
                  <span className="mt-3 inline-flex w-fit items-center gap-1.5 rounded-full bg-gold-primary px-4 py-2 font-display text-sm font-extrabold text-background">Pide por Delivery <ArrowRight className="h-4 w-4" aria-hidden /></span>
                </button>
              </div>
            )}
          </div>
          {slides > 1 && (
            <div className="mt-2 flex justify-center gap-1.5" aria-hidden>
              {Array.from({ length: slides }).map((_, i) => (
                <span key={i} className={`h-1.5 rounded-full transition-all duration-200 ${i === slide ? 'w-5 bg-gold-primary' : 'w-1.5 bg-white/25'}`} />
              ))}
            </div>
          )}
        </section>

        {nearbyBy.map((g) => (
          <section key={g.key} aria-label={g.title}>
            <div className="mb-2.5 flex items-baseline justify-between">
              <h2 className="font-display text-xl font-extrabold tracking-tight">{g.title}</h2>
              <button type="button" onClick={() => { haptics.selection(); setActiveTab('DELIVERY'); }} className="flex min-h-10 items-center gap-1 text-sm font-bold text-gold-primary touch-manipulation">Ver todos <ArrowRight className="h-4 w-4" aria-hidden /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {g.list.map((r) => (
                <button key={r.id} type="button" onClick={() => openPlace(r.id)} className={`overflow-hidden rounded-2xl border border-white/10 bg-surface text-left ${press}`}>
                  <Photo src={r.coverUrl} className="h-24 w-full" />
                  <div className="p-3">
                    <p title={r.name} className="line-clamp-1 font-display text-[15px] font-extrabold">{r.name}</p>
                    <p className="line-clamp-1 text-xs text-text-secondary">{r.category}</p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1 text-xs text-text-secondary"><Bike className="h-4 w-4 text-gold-primary" aria-hidden />{r.prepMinutes}–{r.prepMinutes + 15} min</span>
                      <span className="rounded-full bg-gold-primary px-3 py-1 font-display text-xs font-extrabold text-background">Pedir</span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        ))}

        <button type="button" onClick={() => { haptics.selection(); setActiveTab('DELIVERY'); }} className={`flex min-h-16 w-full items-center gap-3 rounded-2xl border border-gold-primary/25 bg-gold-primary/[0.07] p-3 text-left ${press}`}>
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gold-primary/20 text-gold-primary"><Tag className="h-5 w-5" aria-hidden /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-display text-[15px] font-extrabold leading-tight">Promociones y negocios locales</span>
            <span className="block text-xs leading-snug text-text-secondary">Descubre ofertas, restaurantes y tiendas de la ciudad</span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-gold-primary" aria-hidden />
        </button>
      </div>
    </div>
  );
}
