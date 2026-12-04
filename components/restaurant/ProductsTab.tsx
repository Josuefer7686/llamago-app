'use client';

import { useState } from 'react';
import { ChevronLeft, Pencil, Plus, Trash2 } from 'lucide-react';
import { businessType } from '@/lib/business';
import { ItemEditor } from './ItemEditor';
import { BigButton, Switch, fmtBs, portalApi, type PortalItem, type PortalRestaurant } from './ui';

export function ProductsTab({ restaurant: r, items, onChanged }: { restaurant: PortalRestaurant; items: PortalItem[]; onChanged: () => Promise<void> }) {
  const bt = businessType(r.businessType);
  const [editing, setEditing] = useState<PortalItem | 'new' | null>(null);
  const [confirmDel, setConfirmDel] = useState('');
  const [err, setErr] = useState('');

  if (editing) {
    return (
      <div className="space-y-5">
        <button onClick={() => setEditing(null)} className="flex h-11 items-center gap-1 text-[15px] font-semibold text-gold-light"><ChevronLeft className="h-5 w-5" /> Volver a mis productos</button>
        <h2 className="font-display text-2xl font-bold text-white">{editing === 'new' ? `Nuevo ${bt.thing}` : `Editar ${bt.thing}`}</h2>
        <ItemEditor item={editing === 'new' ? undefined : editing} businessTypeId={r.businessType} existingCategories={[...new Set(items.map((i) => i.category))]}
          onCancel={() => setEditing(null)} onSaved={async () => { setEditing(null); await onChanged(); }} />
      </div>
    );
  }

  const act = async (body: Record<string, unknown>) => {
    setErr('');
    const res = await portalApi('/api/restaurant/me', body);
    if (!res.ok) setErr(res.error || 'No se pudo guardar.');
    await onChanged();
  };

  const groups = new Map<string, PortalItem[]>();
  for (const i of items) (groups.get(i.category || 'Menú') || groups.set(i.category || 'Menú', []).get(i.category || 'Menú')!).push(i);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-bold text-white">Mis productos</h2>
        <span className="text-[15px] text-text-secondary">{items.length} en total</span>
      </div>
      <BigButton onClick={() => setEditing('new')}><Plus className="h-5 w-5" /> Agregar {bt.thing}</BigButton>
      {err && <p role="alert" className="text-sm text-rose-300">{err}</p>}
      {items.length === 0 && <p className="rounded-2xl border border-dashed border-white/12 p-6 text-center text-[16px] text-text-secondary">Todavía no tienes productos. Toca el botón de arriba para agregar el primero.</p>}
      {[...groups.entries()].map(([cat, list]) => (
        <section key={cat}>
          <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-gold-light">{cat}</h3>
          <div className="space-y-2.5">
            {list.map((i) => (
              <div key={i.id} className={`rounded-2xl border border-white/10 bg-surface-2 p-3 ${i.available === false ? 'opacity-70' : ''}`}>
                <div className="flex items-center gap-3">
                  {i.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={i.photo} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
                  ) : <span className="grid h-16 w-16 shrink-0 place-items-center rounded-xl bg-white/5 text-2xl">{bt.emoji}</span>}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[16px] font-bold text-white">{i.name}</p>
                    <p className="text-[15px] text-gold-light">{fmtBs(i.price)}</p>
                  </div>
                  <button aria-label={`Editar ${i.name}`} onClick={() => setEditing(i)} className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-white/12 text-white"><Pencil className="h-5 w-5" /></button>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-white/8 pt-3">
                  <span className="flex items-center gap-3 text-[15px] text-white">
                    <Switch on={i.available !== false} onChange={(v) => act({ action: 'setAvailable', id: i.id, available: v })} label={`${i.name} disponible`} />
                    {i.available !== false ? 'Disponible' : 'Agotado'}
                  </span>
                  {confirmDel === i.id ? (
                    <span className="flex gap-2">
                      <button onClick={() => { setConfirmDel(''); void act({ action: 'deleteItem', id: i.id }); }} className="h-11 rounded-xl bg-rose-500 px-4 text-[15px] font-bold text-white">Sí, borrar</button>
                      <button onClick={() => setConfirmDel('')} className="h-11 rounded-xl border border-white/15 px-4 text-[15px] text-white">No</button>
                    </span>
                  ) : (
                    <button aria-label={`Borrar ${i.name}`} onClick={() => setConfirmDel(i.id)} className="grid h-11 w-11 place-items-center rounded-xl text-rose-300"><Trash2 className="h-5 w-5" /></button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
