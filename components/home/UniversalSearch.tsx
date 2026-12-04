'use client';

import { useSczIndex } from '@/hooks/useSczIndex';
import { searchScz } from '@/lib/sczPlaces';
import { useAppStore } from '@/store/useAppStore';
import { useRegion } from '@/hooks/useRegion';
import { regionAt } from '@/lib/regions';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Bike, MapPin, MapPinned, Search, Send, Store, UtensilsCrossed, X } from 'lucide-react';
import { refreshPlaces, usePlaces } from '@/hooks/usePlaces';
import { DESTINATION_IN_PERSON, type DestinationOption } from '@/services/mockData';
import { bs, type MenuItem, type Restaurant } from '@/lib/delivery';
import { haptics } from '@/utils/haptics';

const fold = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const SUGGESTIONS = ['Mototaxi al mercado', 'Hamburguesa', 'Coca Cola', 'Pizza', 'Pollo', 'Farmacia'];
const TAXI_WORDS = ['taxi', 'moto', 'mototaxi', 'viaje', 'ir a', 'carrera', 'auto', 'motocar'];

type Row =
  | { k: 'taxi'; id: string; dest: DestinationOption }
  | { k: 'place'; id: string; r: Restaurant }
  | { k: 'item'; id: string; it: MenuItem; r: Restaurant };

interface Props {
  restaurants: Restaurant[];
  menu: MenuItem[];
  onTaxi: (dest: DestinationOption | null) => void;
  onPlace: (restaurantId: string) => void;
  /** Abre el mapa para marcar el destino a mano */
  onPickOnMap: () => void;
}

/** Un solo buscador: lugares para viajar, restaurantes, tiendas y productos. */
export function UniversalSearch({ restaurants, menu, onTaxi, onPlace, onPickOnMap }: Props) {
  const extra = usePlaces();
  const region = useRegion();
  const scz = region.id === 'SANTA_CRUZ';
  const sczIdx = useSczIndex(scz);
  const reduce = useReducedMotion();
  const listId = useId();
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const q = fold(text.trim());

  const rows = useMemo<Row[]>(() => {
    if (q.length < 2) return [];
    const out: Row[] = [];
    const wantsTaxi = TAXI_WORDS.some((w) => q.startsWith(w) || w.startsWith(q));
    const places = extra.filter((d) => d.id !== DESTINATION_IN_PERSON.id && regionAt(d.lat, d.lng) === region.id);
    // "mototaxi al mercado" → busca "mercado"
    const destQ = q.replace(/^(mototaxi|taxi|moto|motocar|viaje|ir)\s+(al|a la|a|hasta)?\s*/, '').trim() || q;
    const dests = scz
      ? searchScz(sczIdx, destQ, useAppStore.getState().currentLocation, region.center, wantsTaxi ? 6 : 5)
      : places
          .map((d) => ({ d, byName: fold(d.name).includes(destQ) }))
          .filter((x) => x.byName || [...(x.d.aliases ?? []), x.d.address].some((t) => fold(t).includes(destQ)))
          .sort((a, b) => Number(b.byName) - Number(a.byName) || (a.d.rank ?? 1) - (b.d.rank ?? 1))
          .slice(0, wantsTaxi ? 5 : 3)
          .map((x) => x.d);
    dests.forEach((dest) => out.push({ k: 'taxi', id: `t-${dest.id}`, dest }));
    const open = restaurants.filter((r) => r.active !== false);
    open.filter((r) => fold(`${r.name} ${r.category} ${r.description}`).includes(q)).slice(0, 4)
      .forEach((r) => out.push({ k: 'place', id: `p-${r.id}`, r }));
    const byId = new Map(open.map((r) => [r.id, r]));
    menu.filter((m) => byId.has(m.restaurantId) && fold(`${m.name} ${m.category}`).includes(q)).slice(0, 6)
      .forEach((it) => out.push({ k: 'item', id: `i-${it.id}`, it, r: byId.get(it.restaurantId)! }));
    return out;
  }, [q, restaurants, menu, extra, region.id, region.center, scz, sczIdx]);

  const custom = useMemo<DestinationOption | null>(() => {
    const typed = text.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (typed.length < 2) return null;
    return { id: 'custom-text', name: typed, address: 'Taxímetro: pagas por km recorrido', lat: region.center.lat, lng: region.center.lng, custom: true };
  }, [text, region]);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', down);
    return () => document.removeEventListener('pointerdown', down);
  }, [open]);

  const done = () => { setText(''); setOpen(false); input.current?.blur(); };
  const pick = (row: Row) => {
    haptics.selection();
    done();
    if (row.k === 'taxi') onTaxi(row.dest);
    else onPlace(row.k === 'place' ? row.r.id : row.r.id);
  };

  return (
    <div ref={root} className="relative">
      <div role="combobox" aria-expanded={open} aria-controls={listId} aria-haspopup="listbox" className="flex h-14 items-center gap-3 rounded-2xl border border-white/15 bg-surface pl-4 pr-1.5 transition-colors focus-within:border-gold-primary/70">
        <Search className="h-5 w-5 shrink-0 text-text-secondary" aria-hidden />
        <input
          ref={input}
          value={text}
          onChange={(e) => { setText(e.target.value); setOpen(true); }}
          onFocus={() => { refreshPlaces(); setOpen(true); }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
            if (e.key === 'Enter') { e.preventDefault(); if (rows[0]) pick(rows[0]); else if (custom) { haptics.selection(); done(); onTaxi(custom); } }
          }}
          placeholder="¿Qué necesitas hoy?"
          aria-label="Buscar viajes, restaurantes y productos"
          autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search"
          className="min-w-0 flex-1 bg-transparent text-base text-white outline-none placeholder:text-text-secondary"
        />
        {text ? (
          <button type="button" aria-label="Borrar" onClick={() => { setText(''); input.current?.focus(); }} className="grid h-10 w-10 shrink-0 place-items-center text-text-secondary touch-manipulation"><X className="h-4 w-4" /></button>
        ) : null}
        <button type="button" aria-label="Buscar" onClick={() => { haptics.selection(); setOpen(true); input.current?.focus(); }} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gold-primary text-background touch-manipulation transition-transform active:scale-95">
          <Search className="h-5 w-5" strokeWidth={2.8} />
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            style={{ transformOrigin: 'top center' }}
            className="absolute inset-x-0 top-[calc(100%+8px)] z-40 overflow-hidden rounded-2xl border border-white/10 bg-surface shadow-[0_24px_48px_-12px_rgba(0,0,0,0.9)]"
          >
            {q.length < 2 ? (
              <div className="p-4">
                <p className="mb-2.5 text-xs font-bold text-text-secondary">Prueba buscar</p>
                <div className="flex flex-wrap gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button key={s} type="button" onClick={() => { haptics.selection(); setText(s); input.current?.focus(); }} className="min-h-10 rounded-full border border-white/10 bg-surface-2 px-3.5 text-sm font-semibold touch-manipulation active:scale-95">{s}</button>
                  ))}
                </div>
                <button type="button" onClick={() => { haptics.selection(); done(); onPickOnMap(); }} className="mt-3 flex min-h-12 w-full items-center gap-3 rounded-xl border border-white/10 bg-surface-2 px-3 text-left touch-manipulation active:scale-[0.98]">
                  <MapPinned className="h-5 w-5 shrink-0 text-gold-primary" aria-hidden />
                  <span className="text-[15px] font-semibold">Elegir destino en el mapa</span>
                </button>
              </div>
            ) : (
              <ul id={listId} role="listbox" className="max-h-[56dvh] overflow-y-auto overscroll-contain py-1.5">
                {rows.map((row) => (
                  <li key={row.id} role="option" aria-selected={false}>
                    <button type="button" onClick={() => pick(row)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left touch-manipulation active:bg-white/[0.06]">
                      {row.k === 'item' && row.it.photo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={row.it.photo} alt="" className="h-10 w-10 shrink-0 rounded-xl bg-surface-2 object-cover" />
                      ) : (
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-surface-2 text-gold-primary">
                          {row.k === 'taxi' ? <Bike className="h-[18px] w-[18px]" /> : row.k === 'place' ? <Store className="h-[18px] w-[18px]" /> : <UtensilsCrossed className="h-[18px] w-[18px]" />}
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-bold">
                          {row.k === 'taxi' ? `Viaje a ${row.dest.name}` : row.k === 'place' ? row.r.name : row.it.name}
                        </span>
                        <span className="block truncate text-[13px] text-text-secondary">
                          {row.k === 'taxi' ? (row.dest.address && row.dest.address !== 'Riberalta' ? `${row.dest.address} · ir en taxi` : 'Mototaxi, taxi o motocar') : row.k === 'place' ? `${row.r.category}${row.r.open ? '' : ' · cerrado'}` : `${row.r.name} · ${bs(row.it.price)}`}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
                {custom && (
                  <li>
                    <button type="button" onClick={() => { haptics.selection(); done(); onTaxi(custom); }} className="flex min-h-14 w-full items-center gap-3 border-t border-white/10 px-4 py-2 text-left touch-manipulation active:bg-white/[0.06]">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-surface-2 text-gold-primary"><Send className="h-[18px] w-[18px]" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-bold">Ir a «{custom.name}»</span>
                        <span className="block truncate text-[13px] text-text-secondary"><MapPin className="mr-1 inline h-3 w-3" aria-hidden />El conductor lo ve · taxímetro por km</span>
                      </span>
                    </button>
                  </li>
                )}
                <li>
                  <button type="button" onClick={() => { haptics.selection(); done(); onPickOnMap(); }} className="flex min-h-14 w-full items-center gap-3 border-t border-white/10 px-4 py-2 text-left touch-manipulation active:bg-white/[0.06]">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gold-primary text-background"><MapPinned className="h-[18px] w-[18px]" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-bold">Elegir destino en el mapa</span>
                      <span className="block truncate text-[13px] text-text-secondary">Marca el punto exacto: precio fijo por km</span>
                    </span>
                  </button>
                </li>
                {!rows.length && !custom && <li className="px-4 py-3 text-sm text-text-secondary">Sin resultados</li>}
              </ul>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
