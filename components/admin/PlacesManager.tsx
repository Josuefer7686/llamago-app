'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Crosshair, MapPin, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { PLACE_CATEGORIES, inServiceArea, type Place } from '@/lib/places';
import { fmtCoords, parseCoords } from '@/lib/coords';
import { TagInput } from './TagInput';

const PickerMap = dynamic(() => import('./PlacePickerMap'), { ssr: false, loading: () => <div className="grid h-full place-items-center text-sm text-text-secondary">Cargando mapa…</div> });

const input = 'h-11 w-full rounded-xl border border-white/10 bg-surface-2 px-3 text-[15px] text-white placeholder:text-text-secondary focus:border-gold-primary/60 focus:outline-none';
const label = 'mb-1.5 block text-sm font-semibold text-text-secondary';
const catLabel = (id: string) => PLACE_CATEGORIES.find((c) => c.id === id)?.label ?? 'Otro';

type Draft = { id?: string; name: string; category: Place['category']; kind: string; address: string; aliases: string[]; lat: number | null; lng: number | null; active: boolean };
const EMPTY: Draft = { name: '', category: 'salud', kind: '', address: '', aliases: [], lat: null, lng: null, active: true };
const SOURCE: Record<string, string> = { admin: 'Agregado por ti', osm: 'OpenStreetMap', ovt: 'Overture' };
const toDraft = (p: Place): Draft => ({ id: p.id, name: p.name, category: p.category, kind: p.kind || '', address: p.address, aliases: p.aliases || [], lat: p.lat, lng: p.lng, active: p.active !== false });

async function api(method: 'GET' | 'POST', body?: unknown) {
  const r = await fetch('/api/admin/places', { method, cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 401) throw new Error('UNAUTHORIZED');
  return r.json();
}

export function PlaceForm({ draft, onClose, onSaved, onUnauthorized }: { draft: Draft; onClose: () => void; onSaved: () => void; onUnauthorized: () => void }) {
  const [d, setD] = useState<Draft>(draft);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [locating, setLocating] = useState(false);
  const point = d.lat != null && d.lng != null ? { lat: d.lat, lng: d.lng } : null;
  // Texto de coordenadas: se puede escribir/pegar; se actualiza solo al tocar el mapa
  const [coordText, setCoordText] = useState(point ? fmtCoords(point) : '');
  const [coordErr, setCoordErr] = useState('');
  const setPoint = (lat: number, lng: number) => { setD((x) => ({ ...x, lat, lng })); setCoordText(fmtCoords({ lat, lng })); setCoordErr(''); };
  const applyCoords = (text: string) => {
    setCoordText(text);
    if (!text.trim()) { setCoordErr(''); return; }
    const c = parseCoords(text);
    if (!c) return setCoordErr('No entiendo esas coordenadas. Ejemplo: -11.0055, -66.0700');
    if (!inServiceArea(c.lat, c.lng)) return setCoordErr('Ese punto está fuera de Riberalta y alrededores.');
    setCoordErr('');
    setD((x) => ({ ...x, lat: c.lat, lng: c.lng }));
  };

  const here = () => {
    if (!navigator.geolocation) return setErr('Este navegador no da la ubicación.');
    setLocating(true); setErr('');
    navigator.geolocation.getCurrentPosition(
      (p) => { setLocating(false); if (!inServiceArea(p.coords.latitude, p.coords.longitude)) setErr('Tu ubicación está fuera de Riberalta y alrededores.'); else setPoint(p.coords.latitude, p.coords.longitude); },
      () => { setLocating(false); setErr('No se pudo obtener tu ubicación.'); },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };

  const save = async () => {
    setErr('');
    if (d.name.trim().length < 2) return setErr('Escribe el nombre del lugar.');
    if (!point) return setErr('Toca el mapa o escribe las coordenadas.');
    setBusy(true);
    try {
      const j = await api('POST', { action: 'save', place: { ...d, aliases: d.aliases } });
      if (!j.ok) throw new Error(j.error || 'No se pudo guardar.');
      onSaved();
    } catch (e) {
      if ((e as Error).message === 'UNAUTHORIZED') return onUnauthorized();
      setErr((e as Error).message);
    } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-label={d.id ? 'Editar lugar' : 'Nuevo lugar'}>
      <div className="flex max-h-[100dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-white/10 bg-surface sm:rounded-2xl">
        <header className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <h2 className="font-display text-lg font-extrabold">{d.id ? 'Editar lugar' : 'Nuevo lugar'}</h2>
          <button onClick={onClose} aria-label="Cerrar" className="grid h-10 w-10 place-items-center rounded-xl hover:bg-white/[0.06]"><X className="h-5 w-5" /></button>
        </header>
        <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto p-5 md:grid-cols-2">
          <div className="space-y-4">
            <div><label className={label} htmlFor="pl-name">Nombre</label><input id="pl-name" className={input} value={d.name} maxLength={80} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="Ej.: Farmacia Chávez" /></div>
            <div><label className={label} htmlFor="pl-cat">Tipo</label>
              <select id="pl-cat" className={input} value={d.category} onChange={(e) => setD({ ...d, category: e.target.value as Place['category'] })}>
                {PLACE_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </div>
            <div><label className={label} htmlFor="pl-kind">Qué es (lo que ve la gente)</label><input id="pl-kind" className={input} value={d.kind} maxLength={30} onChange={(e) => setD({ ...d, kind: e.target.value })} placeholder="Ej.: Farmacia, Restaurante, Taller de motos" /></div>
            <div><label className={label} htmlFor="pl-addr">Dirección o referencia</label><input id="pl-addr" className={input} value={d.address} maxLength={120} onChange={(e) => setD({ ...d, address: e.target.value })} placeholder="Ej.: Av. Ejército, frente al mercado" /></div>
            <div><label className={label} htmlFor="pl-alias">Otros nombres (como lo conoce la gente)</label>
              <TagInput id="pl-alias" value={d.aliases} onChange={(aliases) => setD({ ...d, aliases })} placeholder="Escribe y presiona Enter. Ej.: botica" />
              <p className="mt-1 text-xs text-text-secondary">Cada nombre queda en un cuadrito. Así lo encuentran aunque lo busquen distinto.</p>
            </div>
            <label className="flex items-center gap-2.5 text-[15px]"><input type="checkbox" className="h-5 w-5 accent-[#FCEA0D]" checked={d.active} onChange={(e) => setD({ ...d, active: e.target.checked })} /> Visible en la app</label>
          </div>
          <div className="flex min-h-[320px] flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-text-secondary">{point ? 'Punto marcado. Puedes arrastrarlo.' : 'Toca el mapa donde está el lugar'}</span>
              <button type="button" onClick={here} disabled={locating} className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-white/10 px-3 text-sm font-semibold hover:bg-white/[0.05] disabled:opacity-50"><Crosshair className="h-4 w-4" />{locating ? 'Buscando…' : 'Estoy aquí'}</button>
            </div>
            <div className="min-h-[280px] flex-1 overflow-hidden rounded-xl border border-white/10"><PickerMap value={point} onChange={setPoint} /></div>
            <div>
              <label className={label} htmlFor="pl-coords">Coordenadas (latitud, longitud)</label>
              <input id="pl-coords" className={`${input} font-mono tabular-nums`} value={coordText} onChange={(e) => applyCoords(e.target.value)} placeholder="-11.005500, -66.070000" inputMode="text" autoComplete="off" spellCheck={false} />
              <p className={`mt-1 text-xs ${coordErr ? 'text-red-300' : 'text-text-secondary'}`}>{coordErr || 'Escríbelas o pégalas (también sirve un enlace con coordenadas). El punto del mapa se mueve solo.'}</p>
            </div>
          </div>
        </div>
        <footer className="flex items-center justify-end gap-2 border-t border-white/10 px-5 py-4">
          {err && <p role="alert" className="mr-auto text-sm text-red-300">{err}</p>}
          <button onClick={onClose} className="h-11 rounded-xl border border-white/10 px-4 text-sm font-semibold">Cancelar</button>
          <button onClick={save} disabled={busy} className="h-11 rounded-xl bg-gold-primary px-5 text-sm font-black text-background disabled:opacity-60">{busy ? 'Guardando…' : 'Guardar'}</button>
        </footer>
      </div>
    </div>
  );
}

/** Panel: lugares que salen en los buscadores (farmacias, tiendas, etc.). */
export function PlacesManager({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [src, setSrc] = useState('');
  const [limit, setLimit] = useState(60);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [confirmDel, setConfirmDel] = useState<Place | null>(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try { const j = await api('GET'); setPlaces(j.places || []); }
    catch (e) { if ((e as Error).message === 'UNAUTHORIZED') onUnauthorized(); else setErr('No se pudo cargar la lista.'); }
  }, [onUnauthorized]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
  useEffect(() => { void load(); }, [load]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (places || []).filter((p) =>
      (!cat || p.category === cat) && (!src || (p.source || 'admin') === src) &&
      (!t || `${p.name} ${p.kind || ''} ${p.address} ${(p.aliases || []).join(' ')}`.toLowerCase().includes(t)));
  }, [places, q, cat, src]);

  const remove = async (p: Place) => {
    setConfirmDel(null);
    try { await api('POST', { action: 'delete', id: p.id }); void load(); }
    catch (e) { if ((e as Error).message === 'UNAUTHORIZED') onUnauthorized(); else setErr('No se pudo borrar.'); }
  };

  return (
    <div className="min-w-0 max-w-4xl">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">Lugares</h1>
          <p className="mt-1 text-[15px] text-text-secondary">Todo lo que está aquí sale en el buscador y como icono en el mapa de la app. {places ? `${places.length} lugares.` : ''}</p>
        </div>
        <button onClick={() => setEditing(EMPTY)} className="flex h-11 items-center gap-2 rounded-xl bg-gold-primary px-4 text-sm font-black text-background"><Plus className="h-4 w-4" /> Agregar lugar</button>
      </header>

      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <label className="flex h-11 items-center gap-2 rounded-xl border border-white/10 bg-surface-2 px-3">
          <Search className="h-4 w-4 text-text-secondary" aria-hidden />
          <input value={q} onChange={(e) => { setQ(e.target.value); setLimit(60); }} placeholder="Buscar por nombre, tipo o dirección" aria-label="Buscar lugar" className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-text-secondary" />
        </label>
        <select aria-label="Filtrar por tipo" value={cat} onChange={(e) => { setCat(e.target.value); setLimit(60); }} className="h-11 rounded-xl border border-white/10 bg-surface-2 px-3 text-[15px]">
          <option value="">Todos los tipos</option>
          {PLACE_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        <select aria-label="Filtrar por origen" value={src} onChange={(e) => { setSrc(e.target.value); setLimit(60); }} className="h-11 rounded-xl border border-white/10 bg-surface-2 px-3 text-[15px]">
          <option value="">Todo origen</option>
          {Object.entries(SOURCE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>

      {err && <p role="alert" className="mb-3 text-sm text-red-300">{err}</p>}
      {places === null ? <p className="py-6 text-sm text-text-secondary">Cargando…</p> : !shown.length ? (
        <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center">
          <MapPin className="mx-auto h-8 w-8 text-gold-primary" aria-hidden />
          <p className="mt-2 font-display text-lg font-extrabold">{places.length ? 'Ningún lugar coincide' : 'Todavía no agregaste lugares'}</p>
          <p className="mt-1 text-sm text-text-secondary">Toca “Agregar lugar”, escribe el nombre y márcalo en el mapa.</p>
        </div>
      ) : (
        <ul className="divide-y divide-white/10 rounded-2xl border border-white/10">
          {shown.slice(0, limit).map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-4 py-3">
              <MapPin className={`h-5 w-5 shrink-0 ${p.active ? 'text-gold-primary' : 'text-text-secondary'}`} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{p.name}{!p.active && <span className="ml-2 text-xs font-normal text-text-secondary">(oculto)</span>}</p>
                <p className="truncate text-sm text-text-secondary">{p.kind || catLabel(p.category)}{p.address ? ` · ${p.address}` : ''} · <span className="text-white/50">{SOURCE[p.source || 'admin']}</span></p>
              </div>
              <button onClick={() => setEditing(toDraft(p))} aria-label={`Editar ${p.name}`} className="grid h-10 w-10 place-items-center rounded-lg hover:bg-white/[0.06]"><Pencil className="h-4 w-4" /></button>
              <button onClick={() => setConfirmDel(p)} aria-label={`Borrar ${p.name}`} className="grid h-10 w-10 place-items-center rounded-lg text-red-300 hover:bg-red-400/10"><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
          {shown.length > limit && (
            <li className="p-3 text-center">
              <button onClick={() => setLimit((l) => l + 120)} className="h-10 rounded-xl border border-white/10 px-4 text-sm font-semibold hover:bg-white/[0.05]">Ver más ({shown.length - limit} restantes)</button>
            </li>
          )}
        </ul>
      )}

      {editing && <PlaceForm draft={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} onUnauthorized={onUnauthorized} />}
      {confirmDel && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 px-5" role="dialog" aria-modal="true" aria-label="Borrar lugar">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-surface p-6">
            <h2 className="font-display text-lg font-extrabold">¿Borrar “{confirmDel.name}”?</h2>
            <p className="mt-2 text-[15px] text-text-secondary">Deja de salir en el buscador. Si solo quieres esconderlo un tiempo, edítalo y quita “Visible en la app”.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setConfirmDel(null)} className="h-11 rounded-xl border border-white/10 px-4 text-sm font-semibold">Cancelar</button>
              <button onClick={() => remove(confirmDel)} className="h-11 rounded-xl bg-red-500 px-4 text-sm font-black text-white">Borrar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
