'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { businessType } from '@/lib/business';
import type { ItemOption } from '@/lib/delivery';
import { BigButton, ErrorNote, Field, PhotoPicker, inputCls, portalApi, type PortalItem } from './ui';

function OptionsEditor({ title, hint, list, onChange }: { title: string; hint: string; list: ItemOption[]; onChange: (l: ItemOption[]) => void }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <p className="text-[15px] font-bold text-white">{title}</p>
      <p className="mb-3 text-sm text-text-secondary">{hint}</p>
      <div className="space-y-2">
        {list.map((o, i) => (
          <div key={i} className="flex gap-2">
            <input aria-label="Nombre" className={`${inputCls} !h-12 flex-1`} value={o.name} placeholder="Nombre" maxLength={40}
              onChange={(e) => onChange(list.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            <input aria-label="Precio extra en Bs" className={`${inputCls} !h-12 !w-24`} value={o.extra || ''} placeholder="+ Bs" inputMode="decimal"
              onChange={(e) => onChange(list.map((x, j) => (j === i ? { ...x, extra: Number(e.target.value.replace(',', '.')) || 0 } : x)))} />
            <button type="button" aria-label="Quitar" onClick={() => onChange(list.filter((_, j) => j !== i))}
              className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-white/10 text-rose-300"><Trash2 className="h-5 w-5" /></button>
          </div>
        ))}
      </div>
      {list.length < 12 && (
        <button type="button" onClick={() => onChange([...list, { id: `o${Date.now().toString(36)}${list.length}`, name: '', extra: 0 }])}
          className="mt-3 flex h-11 items-center gap-1.5 rounded-xl px-3 text-[15px] font-bold text-gold-light"><Plus className="h-5 w-5" /> Agregar</button>
      )}
    </div>
  );
}

/** Formulario simple de un producto (nuevo o existente). Guarda en el servidor y avisa con `onSaved`. */
export function ItemEditor({ item, businessTypeId, existingCategories, onSaved, onCancel }: {
  item?: PortalItem; businessTypeId?: string; existingCategories: string[]; onSaved: () => void; onCancel: () => void;
}) {
  const bt = businessType(businessTypeId);
  const [name, setName] = useState(item?.name || '');
  const [price, setPrice] = useState(item ? String(item.price) : '');
  const [description, setDescription] = useState(item?.description || '');
  const [category, setCategory] = useState(item?.category || '');
  const [photo, setPhoto] = useState(item?.photo || '');
  const [photoData, setPhotoData] = useState('');
  const [removePhoto, setRemovePhoto] = useState(false);
  const [sizes, setSizes] = useState<ItemOption[]>(item?.sizes || []);
  const [extras, setExtras] = useState<ItemOption[]>(item?.extras || []);
  const [sauces, setSauces] = useState<ItemOption[]>(item?.sauces || []);
  const [showOpts, setShowOpts] = useState(!!(item?.sizes?.length || item?.extras?.length || item?.sauces?.length));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const suggestions = [...new Set([...existingCategories, ...bt.suggest])].slice(0, 8);

  const save = async () => {
    setErr('');
    if (name.trim().length < 2) return setErr(`Escribe el nombre del ${bt.thing}.`);
    const p = Number(price.replace(',', '.'));
    if (!(p > 0)) return setErr('Pon el precio en Bs. Por ejemplo: 25');
    setBusy(true);
    const r = await portalApi('/api/restaurant/me', {
      action: 'saveItem',
      item: { id: item?.id, name, price: p, description, category: category || bt.suggest[0], sizes, extras, sauces, photoData: photoData || undefined, removePhoto },
    });
    setBusy(false);
    if (!r.ok) return setErr(r.error || 'No se pudo guardar.');
    onSaved();
  };

  return (
    <div className="space-y-5">
      <PhotoPicker title={`Foto del ${bt.thing} (opcional)`} hint="Con foto se vende mucho más. Tómala de cerca y con buena luz." shape="square" maxSide={900} maxBytes={160_000}
        value={removePhoto ? '' : photo} onPick={(d) => { setPhoto(d); setPhotoData(d); setRemovePhoto(false); }} />
      {photo && !removePhoto && (
        <button type="button" onClick={() => { setPhoto(''); setPhotoData(''); setRemovePhoto(true); }} className="text-sm font-semibold text-rose-300">Quitar foto</button>
      )}
      <Field label={`Nombre del ${bt.thing}`}>
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Ej: Pollo a la broaster" />
      </Field>
      <Field label="Precio (Bs)">
        <input className={inputCls} value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="Ej: 25" />
      </Field>
      <Field label="Descripción (opcional)" hint="Qué trae, tamaño, sabor…">
        <textarea className={`${inputCls} !h-24 py-3`} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={140} />
      </Field>
      <div>
        <Field label="¿En qué grupo va?" hint="Para ordenar tu menú. Escribe uno nuevo o toca uno.">
          <input className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)} maxLength={30} placeholder={bt.suggest[0]} />
        </Field>
        <div className="mt-2 flex flex-wrap gap-2">
          {suggestions.map((c) => (
            <button key={c} type="button" onClick={() => setCategory(c)}
              className={`h-10 rounded-full border px-4 text-[15px] ${category === c ? 'border-gold-primary bg-gold-primary/15 font-bold text-gold-light' : 'border-white/12 text-white/80'}`}>{c}</button>
          ))}
        </div>
      </div>

      {!showOpts ? (
        <button type="button" onClick={() => setShowOpts(true)} className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-white/12 text-[15px] font-semibold text-white/85">
          <Plus className="h-5 w-5" /> Agregar tamaños, extras o salsas (opcional)
        </button>
      ) : (
        <div className="space-y-3">
          <OptionsEditor title="Tamaños" hint="El cliente elige uno. Ej: Personal, Familiar (+ Bs 15)." list={sizes} onChange={setSizes} />
          <OptionsEditor title="Extras" hint="El cliente puede elegir varios. Ej: Queso extra (+ Bs 3)." list={extras} onChange={setExtras} />
          <OptionsEditor title="Salsas" hint="El cliente puede elegir varias. Ej: Ají, Mayonesa (gratis)." list={sauces} onChange={setSauces} />
        </div>
      )}

      <ErrorNote text={err} />
      <div className="space-y-3 pb-4">
        <BigButton onClick={save} busy={busy}>Guardar {bt.thing}</BigButton>
        <BigButton tone="ghost" onClick={onCancel}>Cancelar</BigButton>
      </div>
    </div>
  );
}
