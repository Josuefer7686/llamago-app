'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Bell,
  Bike,
  Gift,
  MapPin,
  Package,
  PartyPopper,
  Sparkles,
  Tag,
  UtensilsCrossed,
  ChevronRight,
} from 'lucide-react';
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
import { FireworksCanvas } from '@/components/shared/FireworksCanvas';

interface Props {
  onTaxi: (dest: DestinationOption | null) => void;
  onPickOnMap: () => void;
  onTerminal: () => void;
}

const press = 'touch-manipulation transition-transform duration-150 ease-out active:scale-[0.97]';
const YEAR_DIGITS = ['2', '0', '2', '7'];

export function HomeDashboard({ onTaxi, onTerminal, onPickOnMap }: Props) {
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const here = useAppStore((s) => s.currentLocation);
  const region = useRegion();
  const [allRestaurants, setRestaurants] = useState<Restaurant[]>([]);
  const restaurants = useMemo(
    () => allRestaurants.filter((r) => regionAt(r.lat, r.lng) === region.id),
    [allRestaurants, region.id],
  );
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

  const nearbyBy = useMemo(() => {
    const all = restaurants.filter((r) => r.active !== false && r.open);
    if (here) all.sort((a, b) => roadKm(here, a) - roadKm(here, b));
    return [
      { key: 'food', title: 'Restaurantes cercanos', list: all.filter((r) => !isStore(r)).slice(0, 6) },
      { key: 'stores', title: 'Tiendas cercanas', list: all.filter((r) => isStore(r)).slice(0, 6) },
    ].filter((g) => g.list.length > 0);
  }, [restaurants, here]);

  const services = [
    {
      label: 'Taxi',
      sub: surge.raining ? 'Lluvia · tarifa activa' : surge.night ? 'Tarifa nocturna' : 'Muévete rápido',
      icon: Bike,
      go: () => {
        haptics.impact();
        onTaxi(null);
      },
    },
    {
      label: 'Delivery',
      sub: 'Comida y tiendas',
      icon: UtensilsCrossed,
      go: () => {
        haptics.impact();
        setActiveTab('DELIVERY');
      },
    },
    {
      label: 'Mandados',
      sub: 'Compras y envíos',
      icon: Package,
      go: () => {
        haptics.impact();
        onTerminal();
      },
    },
  ];

  return (
    <div className="relative h-full overflow-x-hidden overflow-y-auto overscroll-contain bg-[#070807]">
      {/* Resplandor champagne superior */}
      <div
        aria-hidden
        className="pointer-events-none absolute -right-10 -top-12 h-44 w-44 rounded-full bg-[#FFEB12]/14 blur-3xl"
      />

      <div className="mx-auto w-full max-w-[430px] space-y-4 px-4 pb-8 pt-[max(1rem,env(safe-area-inset-top))]">
        {/* Header 2027 limpio */}
        <header className="relative z-10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/icon.png"
              alt="LlamaGO"
              className="h-10 w-10 rounded-xl border border-[#FFEB12]/35 object-cover shadow-[0_2px_12px_rgba(255,235,18,0.25)]"
            />
            <div className="leading-none">
              <p className="font-display text-[18px] font-black tracking-[-0.03em]">
                <span className="text-[#FFEB12]">LLAMA</span>
                <span className="text-white">GO</span>
              </p>
              <p className="mt-0.5 text-[8px] font-bold tracking-[0.08em] text-[#C8C2A8]">
                PIDE, VIAJA Y DISFRUTA...
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              aria-label="Notificaciones y mensajes"
              onClick={() => {
                haptics.selection();
                setActiveTab('MESSAGES');
              }}
              className={`grid h-10 w-10 place-items-center rounded-full border border-white/12 bg-[#141511] text-white/90 ${press}`}
            >
              <Bell className="h-[18px] w-[18px]" />
            </button>
            <span className="flex h-10 items-center gap-1.5 rounded-full border border-white/12 bg-[#141511] px-3 text-[12.5px] font-bold text-white">
              <MapPin className="h-3.5 w-3.5 text-[#FFEB12]" aria-hidden />
              {region.name}
            </span>
          </div>
        </header>

        {/* Buscador universal real (lugares + restaurantes + platos) */}
        <UniversalSearch
          restaurants={restaurants}
          menu={menu}
          onTaxi={onTaxi}
          onPlace={(id) => openPlace(id)}
          onPickOnMap={onPickOnMap}
        />

        {/* Banner vivo Feliz Año Nuevo 2027 */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="relative overflow-hidden rounded-[24px] border border-[#F5C542]/45 bg-gradient-to-br from-[#2B2210] via-[#171411] to-[#11131B] p-4 shadow-[0_14px_34px_rgba(0,0,0,0.55)]"
        >
          <FireworksCanvas density="card" className="opacity-90" />
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/10 to-transparent animate-[ny-sheen_5.2s_ease-in-out_infinite]"
          />

          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#FFEB12]/30 bg-black/45 px-2.5 py-0.5 text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#FFEB12] backdrop-blur-md">
                <PartyPopper className="h-3 w-3" />
                Feliz Año Nuevo
              </div>
              <h2 className="mt-2 font-display text-[21px] font-black leading-none tracking-[-0.03em] text-white">
                ¡Bienvenido 2027!
              </h2>
              <p className="mt-1.5 text-[12px] font-medium text-[#E6DFC5]">
                Viajes y delivery con tarifa clara en {region.name}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-0.5 rounded-2xl border border-[#FFEB12]/40 bg-black/55 px-2.5 py-1.5 backdrop-blur-md">
              {YEAR_DIGITS.map((digit, idx) => (
                <motion.span
                  key={`${digit}-${idx}`}
                  animate={{ y: [0, -4, 0], scale: [1, 1.07, 1] }}
                  transition={{
                    duration: 2.2,
                    repeat: Infinity,
                    delay: idx * 0.16,
                    ease: 'easeInOut',
                  }}
                  className="font-display text-[22px] font-black leading-none tracking-tight text-transparent bg-clip-text bg-gradient-to-b from-[#FFF8B0] via-[#FFEB12] to-[#FB923C]"
                >
                  {digit}
                </motion.span>
              ))}
            </div>
          </div>
        </motion.div>

        {/* 3 Tarjetas de servicio reales */}
        <div className="grid grid-cols-3 gap-2.5">
          {services.map(({ label, sub, icon: Icon, go }) => (
            <button
              key={label}
              type="button"
              onClick={go}
              className={`flex min-h-[126px] flex-col items-start rounded-[22px] border border-white/12 bg-gradient-to-b from-[#171814] to-[#11120E] p-3 text-left shadow-[0_8px_22px_rgba(0,0,0,0.35)] ${press}`}
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFEB12]/14 text-[#FFEB12]">
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              <span className="mt-3 font-display text-[15px] font-extrabold leading-tight text-white">
                {label}
              </span>
              <span className="mt-0.5 line-clamp-2 text-[11px] leading-[1.25] text-[#A8A8A0]">
                {sub}
              </span>
              <span className="mt-auto pt-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#FFEB12]/16 text-[#FFEB12]">
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </span>
            </button>
          ))}
        </div>

        {/* Carrusel de destacados reales o tarjeta festiva 2027 */}
        <section aria-label="Destacados" className="-mx-4">
          <div
            ref={track}
            onScroll={(e) => setSlide(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
            className="flex snap-x snap-mandatory overflow-x-auto px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {ads.length ? (
              ads.map((r) => (
                <div key={r.id} className="w-full shrink-0 snap-center px-4">
                  <button
                    type="button"
                    onClick={() => openPlace(r.id, 'home')}
                    className={`relative block h-[170px] w-full overflow-hidden rounded-[24px] border border-[#F5C542]/35 text-left ${press}`}
                  >
                    <SeenTracker restaurantId={r.id} slot="home" />
                    <Photo src={r.coverUrl} className="absolute inset-0 h-full w-full" />
                    <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/55 to-black/10" />
                    <SponsoredTag className="absolute left-4 top-4" />
                    <div className="absolute inset-y-0 left-0 flex w-[70%] flex-col justify-end gap-1 p-4">
                      <p title={r.name} className="line-clamp-2 font-display text-2xl font-extrabold leading-tight text-white [overflow-wrap:anywhere]">
                        {r.name}
                      </p>
                      <p className="line-clamp-2 text-xs leading-snug text-white/80 [overflow-wrap:anywhere]">
                        {r.adHeadline || r.description}
                      </p>
                      <span className="mt-2 inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded-full bg-[#FFEB12] px-4 py-2 font-display text-xs font-extrabold text-[#090A08]">
                        Pide por Delivery <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                      </span>
                    </div>
                  </button>
                </div>
              ))
            ) : (
              <div className="w-full shrink-0 px-4">
                <button
                  type="button"
                  onClick={() => {
                    haptics.impact();
                    setActiveTab('DELIVERY');
                  }}
                  className={`relative block w-full overflow-hidden rounded-[24px] border border-[#F5C542]/40 bg-gradient-to-br from-[#271F10] via-[#161512] to-[#151224] p-4 text-left shadow-[0_14px_34px_rgba(0,0,0,0.45)] ${press}`}
                >
                  <FireworksCanvas density="card" className="opacity-85" />
                  <motion.span
                    aria-hidden
                    animate={{ scale: [0.96, 1.04, 0.96], opacity: [0.16, 0.28, 0.16] }}
                    transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
                    className="pointer-events-none absolute -bottom-2 right-2 select-none font-display text-[68px] font-black leading-none tracking-[-0.05em] text-transparent bg-clip-text bg-gradient-to-tr from-[#FFEB12] via-[#FF4D8D] to-[#38BDF8]"
                  >
                    2027
                  </motion.span>
                  <motion.div
                    aria-hidden
                    animate={{ y: [0, -6, 0], rotate: [-6, 4, -6] }}
                    transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
                    className="pointer-events-none absolute right-4 top-3 flex h-10 w-10 items-center justify-center rounded-2xl border border-[#FF4D8D]/40 bg-[#FF4D8D]/20 text-[#FF8BB4] backdrop-blur-md"
                  >
                    <Gift className="h-5 w-5" />
                  </motion.div>
                  <motion.div
                    aria-hidden
                    animate={{ y: [0, 5, 0], rotate: [8, -5, 8] }}
                    transition={{ duration: 2.6, repeat: Infinity, delay: 0.4, ease: 'easeInOut' }}
                    className="pointer-events-none absolute right-16 top-7 flex h-7 w-7 items-center justify-center rounded-xl border border-[#38BDF8]/35 bg-[#38BDF8]/18 text-[#7DD3FC] backdrop-blur-md"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                  </motion.div>
                  <div className="relative z-10 max-w-[78%]">
                    <p className="font-display text-[18.5px] font-black leading-[1.15] tracking-[-0.02em] text-white">
                      Pide comida y compras y festeja el Año Nuevo{' '}
                      <span className="text-[#FFEB12]">2027</span>
                    </p>
                    <p className="mt-1.5 text-[12px] text-[#D2CEC0]">
                      De los negocios de {region.name} directo a tu puerta · Pago por QR
                    </p>
                    <span className="mt-3.5 inline-flex items-center gap-1.5 rounded-full bg-gradient-to-b from-[#FFF24A] to-[#FFEB12] px-4 py-2 text-[12.5px] font-extrabold text-[#090A08] shadow-[0_8px_20px_rgba(255,235,18,0.28)]">
                      Pide por Delivery <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                    </span>
                  </div>
                </button>
              </div>
            )}
          </div>
          {slides > 1 && (
            <div className="mt-2 flex justify-center gap-1.5" aria-hidden>
              {Array.from({ length: slides }).map((_, i) => (
                <span
                  key={i}
                  className={`h-1.5 rounded-full transition-all duration-200 ${i === slide ? 'w-5 bg-[#FFEB12]' : 'w-1.5 bg-white/25'}`}
                />
              ))}
            </div>
          )}
        </section>

        {/* Restaurantes y tiendas cercanos en vivo desde Firestore */}
        {nearbyBy.map((g) => (
          <section key={g.key} aria-label={g.title}>
            <div className="mb-2.5 flex items-baseline justify-between">
              <h2 className="font-display text-[17px] font-extrabold tracking-tight text-white">
                {g.title}
              </h2>
              <button
                type="button"
                onClick={() => {
                  haptics.selection();
                  setActiveTab('DELIVERY');
                }}
                className="flex min-h-10 items-center gap-1 text-[12.5px] font-bold text-[#FFEB12] touch-manipulation"
              >
                Ver todos <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {g.list.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => openPlace(r.id)}
                  className={`overflow-hidden rounded-[20px] border border-white/12 bg-[#131411] text-left ${press}`}
                >
                  <Photo src={r.coverUrl} className="h-24 w-full" />
                  <div className="p-3">
                    <p title={r.name} className="line-clamp-1 font-display text-[14px] font-extrabold text-white">
                      {r.name}
                    </p>
                    <p className="line-clamp-1 text-[11px] text-[#A8A8A0]">{r.category}</p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1 text-[11px] text-[#A8A8A0] tabular-nums">
                        <Bike className="h-3.5 w-3.5 text-[#FFEB12]" aria-hidden />
                        {r.prepMinutes}–{r.prepMinutes + 15} min
                      </span>
                      <span className="rounded-full bg-[#FFEB12] px-2.5 py-1 font-display text-[11px] font-extrabold text-[#090A08]">
                        Pedir
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        ))}

        {/* Tarjeta acceso rápido promociones */}
        <button
          type="button"
          onClick={() => {
            haptics.selection();
            setActiveTab('DELIVERY');
          }}
          className={`flex min-h-16 w-full items-center gap-3 rounded-[22px] border border-[#F5C542]/28 bg-[#131411] p-3.5 text-left ${press}`}
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#FFEB12]/16 text-[#FFEB12]">
            <Tag className="h-5 w-5" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-display text-[14.5px] font-extrabold leading-tight text-white">
              Promociones y negocios locales
            </span>
            <span className="block text-[11.5px] leading-snug text-[#A8A8A0]">
              Descubre restaurantes y tiendas abiertas ahora · Pago por QR
            </span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-[#FFEB12]" aria-hidden />
        </button>
      </div>
    </div>
  );
}
