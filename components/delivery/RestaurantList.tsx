'use client';

import { useRegion } from '@/hooks/useRegion';
import { regionAt } from '@/lib/regions';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, MapPin, Receipt, Search, Star, Bike, ChevronRight, X, UtensilsCrossed, Store } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import {
  DELIVERY_CATEGORIES, PROMO_ORDERS, STATUS_LABEL, activePlan, bs, deliveryFeeFor, fmtKm, roadKm, isStore,
  type DeliveryOrder, type Restaurant,
} from '@/lib/delivery';
import { haptics } from '@/utils/haptics';
import { useDeliveryPromo } from '@/hooks/useDeliveryPromo';
import { Photo, Skeleton, StatusPill, motion, useStagger } from './ui';
import { LaterChips, RecommendedCarousel, SeenTracker, SponsoredTag } from './Ads';
import { trackClick } from '@/services/adClient';

interface Props {
  restaurants: Restaurant[] | null;
  failed: boolean;
  activeOrder: DeliveryOrder | null;
  onOpen: (id: string) => void;
  onTrack: (id: string) => void;
  onOrders: () => void;
}

const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function RestaurantList({ restaurants, failed, activeOrder, onOpen, onTrack, onOrders }: Props) {
  const here = useAppStore((s) => s.currentLocation);
  const region = useRegion();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string>('Todos');
  const [stores, setStores] = useState(false);
  // Cuántos negocios hay de cada tipo en tu ciudad (para el numerito de cada pestaña)
  const counts = useMemo(() => {
    const here2 = (restaurants || []).filter((r) => r.active !== false && regionAt(r.lat, r.lng) === region.id);
    return { food: here2.filter((r) => !isStore(r)).length, stores: here2.filter((r) => isStore(r)).length };
  }, [restaurants, region.id]);
  // Si todavía no hay restaurantes pero sí tiendas, se abre directo en Tiendas (una sola vez)
  const autoSwitched = useRef(false);
  useEffect(() => {
    if (!restaurants || autoSwitched.current) return;
    autoSwitched.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- decide la pestaña al llegar los datos
    if (counts.food === 0 && counts.stores > 0) setStores(true);
  }, [restaurants, counts]);
  const stagger = useStagger();
  const promo = useDeliveryPromo();

  const list = useMemo(() => {
    if (!restaurants) return [];
    const term = norm(q.trim());
    return restaurants
      .filter((r) => regionAt(r.lat, r.lng) === region.id)
      .map((r) => ({ r, km: here ? roadKm(here, { lat: r.lat, lng: r.lng }) : null }))
      .filter(({ r }) => isStore(r) === stores && (stores || cat === 'Todos' || r.category === cat) && (!term || norm(`${r.name} ${r.category} ${r.description}`).includes(term)))
      // Los patrocinados primero (Premium, luego Destacado), después abiertos y por último los más cercanos
      .sort((a, b) => Number(!!activePlan(b.r)) + Number(activePlan(b.r) === 'PREMIUM') - (Number(!!activePlan(a.r)) + Number(activePlan(a.r) === 'PREMIUM'))
        || Number(b.r.open) - Number(a.r.open) || (a.km ?? 0) - (b.km ?? 0));
  }, [restaurants, q, cat, here, stores, region.id]);

  return (
    <div className="h-full overflow-y-auto overscroll-contain pb-8">
      <header className="px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="mx-auto flex max-w-[430px] items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-text-secondary">
              <MapPin className="h-3.5 w-3.5 text-gold-primary" aria-hidden /> {region.name}
            </p>
            <h1 className="mt-1 font-display text-[28px] font-extrabold italic leading-[1.05] tracking-tight">
              {stores ? <>¿Qué <span className="text-gold-primary">necesitas</span> hoy?</> : <>¿Qué se te <span className="text-gold-primary">antoja</span> hoy?</>}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => { haptics.selection(); onOrders(); }}
            aria-label="Mis pedidos"
            className="mt-1 flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.07] px-3.5 text-sm font-semibold touch-manipulation transition-transform duration-150 ease-out active:scale-95"
          >
            <Receipt className="h-[18px] w-[18px] text-gold-primary" aria-hidden /> Mis pedidos
          </button>
        </div>

        <div className="relative mx-auto mt-3 max-w-[430px]">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-text-secondary" aria-hidden />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={stores ? "Busca una tienda o un producto" : "Busca un restaurante o un plato"}
            aria-label="Buscar"
            enterKeyHint="search"
            className="h-12 w-full rounded-2xl border border-white/10 bg-surface pl-12 pr-11 text-base text-white placeholder:text-text-secondary focus:border-gold-primary/60 focus:outline-none"
          />
          {q && (
            <button type="button" onClick={() => setQ('')} aria-label="Borrar búsqueda" className="absolute right-1.5 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full text-text-secondary touch-manipulation">
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>

        <div className="mx-auto mt-3 grid max-w-[430px] grid-cols-2 gap-1.5 rounded-2xl bg-white/[0.06] p-1.5" role="tablist" aria-label="Qué quieres pedir">
          {([[false, 'Comida', UtensilsCrossed], [true, 'Tiendas', Store]] as const).map(([v, t, Icon]) => (
            <button key={t} role="tab" aria-selected={stores === v} type="button" onClick={() => { haptics.selection(); setStores(v); setQ(''); }}
              className={`flex min-h-12 items-center justify-center gap-2 rounded-xl font-display text-base font-extrabold touch-manipulation transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97] ${stores === v ? 'bg-gold-primary text-background' : 'text-white'}`}>
              <Icon className="h-5 w-5" aria-hidden /> {t}
              {(v ? counts.stores : counts.food) > 0 && <span className={`grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-xs font-extrabold ${stores === v ? 'bg-background/20 text-background' : 'bg-gold-primary text-background'}`}>{v ? counts.stores : counts.food}</span>}
            </button>
          ))}
        </div>

        {!stores && <div className="mx-auto mt-3 flex max-w-[430px] gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Categorías">
          {DELIVERY_CATEGORIES.map((c) => (
            <button
              key={c}
              role="tab"
              aria-selected={cat === c}
              type="button"
              onClick={() => { haptics.selection(); setCat(c); }}
              className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-bold touch-manipulation transition-[background-color,color,transform] duration-150 ease-out active:scale-95 ${
                cat === c ? 'bg-gold-primary text-background' : 'bg-white/[0.07] text-white'
              }`}
            >
              {c}
            </button>
          ))}
        </div>}
      </header>

      <div className="mx-auto max-w-[430px] space-y-4 px-4">
        {promo.active && (
          <div className="flex items-center gap-3 rounded-2xl bg-gold-primary px-4 py-3 text-background">
            <span className="text-2xl" aria-hidden>🎁</span>
            <p className="font-display text-[15px] font-extrabold leading-tight">{promo.left === PROMO_ORDERS ? `Tus primeros ${PROMO_ORDERS} pedidos: ¡envío a mitad de precio!` : `Te quedan ${promo.left} pedido${promo.left === 1 ? '' : 's'} con envío a mitad de precio`}</p>
          </div>
        )}
        {activeOrder && (
          <motion.button
            type="button"
            onClick={() => { haptics.impact(); onTrack(activeOrder.id); }}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
            className="flex w-full items-center gap-3 rounded-2xl border border-gold-primary/40 bg-gold-primary/10 p-3.5 text-left touch-manipulation active:scale-[0.99]"
          >
            <span className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gold-primary text-background">
              <Bike className="h-6 w-6" aria-hidden />
              <span className="absolute -right-0.5 -top-0.5 h-3 w-3 animate-ping rounded-full bg-gold-primary" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-display text-base font-extrabold">{STATUS_LABEL[activeOrder.status]}</span>
              <span className="block truncate text-sm text-text-secondary">{activeOrder.restaurantName} · {bs(activeOrder.total)}</span>
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-gold-primary" aria-hidden />
          </motion.button>
        )}

        <LaterChips restaurants={restaurants} onOpen={onOpen} />
        {!stores && cat === 'Todos' && !q && restaurants && <RecommendedCarousel restaurants={restaurants.filter((r) => !isStore(r))} onOpen={onOpen} />}

        {restaurants === null && !failed && (
          <div className="space-y-4" aria-busy="true" aria-label="Cargando restaurantes">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-60" />)}
          </div>
        )}

        {failed && (
          <p className="rounded-2xl bg-surface p-5 text-center text-sm text-text-secondary">
            No pudimos cargar los restaurantes. Revisa tu conexión e intenta otra vez.
          </p>
        )}

        {restaurants && !list.length && !failed && (
          <div className="rounded-3xl bg-surface p-8 text-center">
            <p className="font-display text-lg font-extrabold">{restaurants.length ? 'No encontramos nada así' : stores ? 'Muy pronto, tiendas aquí' : 'Muy pronto, restaurantes aquí'}</p>
            <p className="mt-1.5 text-sm text-text-secondary">
              {restaurants.length ? 'Prueba con otra palabra o cambia de categoría.' : 'Estamos sumando los mejores sabores de Riberalta.'}
            </p>
            {!restaurants.length ? null : !stores && counts.food === 0 && counts.stores > 0 && (
              <button type="button" onClick={() => { haptics.selection(); setStores(true); setQ(''); }} className="mt-4 min-h-12 rounded-full bg-gold-primary px-6 font-display text-sm font-extrabold text-background touch-manipulation active:scale-95">
                Ver {counts.stores} {counts.stores === 1 ? 'tienda' : 'tiendas'}
              </button>
            )}
          </div>
        )}

        {list.map(({ r, km }, i) => {
          const fee = km != null ? bs(promo.customerFee(deliveryFeeFor(km))) : null;
          return (
            <motion.button
              key={r.id}
              type="button"
              {...stagger(i)}
              onClick={() => { haptics.selection(); if (activePlan(r)) trackClick(r.id, 'list'); onOpen(r.id); }}
              className="block w-full overflow-hidden rounded-3xl border border-white/10 bg-surface text-left touch-manipulation transition-transform duration-150 ease-out active:scale-[0.985]"
            >
              <div className="relative">
                {activePlan(r) && <SeenTracker restaurantId={r.id} slot="list" />}
                <Photo src={r.coverUrl} alt="" className={`h-40 w-full ${r.open ? '' : 'grayscale'}`} />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-surface via-transparent to-transparent" />
                <div className="absolute left-3 top-3 flex gap-2">
                  {r.open ? <StatusPill tone="green">Abierto</StatusPill> : <StatusPill tone="gray">Cerrado</StatusPill>}
                  {r.demo && <StatusPill tone="gold">Demo</StatusPill>}
                  {activePlan(r) && <SponsoredTag />}
                </div>
                {r.rating ? (
                  <span className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-xs font-bold backdrop-blur-md">
                    <Star className="h-3.5 w-3.5 fill-gold-primary text-gold-primary" aria-hidden /> {r.rating.toFixed(1)}
                  </span>
                ) : null}
              </div>
              <div className="px-4 pb-4 pt-1">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="truncate font-display text-xl font-extrabold tracking-tight">{r.name}</h2>
                  <span className="shrink-0 text-xs font-semibold text-gold-primary">{r.category}</span>
                </div>
                <p className="mt-0.5 line-clamp-1 text-sm text-text-secondary">{r.description}</p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-semibold text-text-secondary">
                  <span className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" aria-hidden /> {r.prepMinutes + (km != null ? Math.round(km * 4) : 10)} min</span>
                  {fee && <span className="flex items-center gap-1.5"><Bike className="h-3.5 w-3.5" aria-hidden /> Envío {fee}</span>}
                  {km != null && <span className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" aria-hidden /> {fmtKm(km)}</span>}
                </div>
              </div>
            </motion.button>
          );
        })}

        {restaurants && !failed && (
          <a href="/descargar-restaurantes" className="flex items-center gap-3 rounded-3xl border border-gold-primary/25 bg-gold-primary/[0.07] p-4 touch-manipulation transition-transform duration-150 ease-out active:scale-[0.985]">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gold-primary/15 text-xl" aria-hidden>🏪</span>
            <span className="min-w-0 flex-1">
              <span className="block font-display text-[15px] font-extrabold">¿Tienes un negocio?</span>
              <span className="block text-xs text-text-secondary">Véndelo en LlamaGO. Es gratis.</span>
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-gold-primary" aria-hidden />
          </a>
        )}
      </div>
    </div>
  );
}
