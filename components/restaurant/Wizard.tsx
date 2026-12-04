'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { Check, ChevronLeft, LocateFixed, Pencil, Plus } from 'lucide-react';
import { BUSINESS_TYPES, businessType, missingForSubmit } from '@/lib/business';
import { DELIVERY_CATEGORIES } from '@/lib/delivery';
import { ItemEditor } from './ItemEditor';
import { BigButton, ErrorNote, Field, PhotoPicker, fmtBs, inputCls, portalApi, type PortalItem, type PortalRestaurant } from './ui';

const PickerMap = dynamic(() => import('@/components/admin/PlacePickerMap'), { ssr: false, loading: () => <div className="grid h-full place-items-center text-sm text-text-secondary">Cargando mapa…</div> });

const STEPS = ['Tu negocio', 'Datos', 'Ubicación', 'Fotos', 'Productos', 'Enviar'];
const PREP = [10, 15, 20, 30, 45];

/** Registro paso a paso. Todo se guarda en el servidor al avanzar: si se sale, retoma donde quedó. */
export function Wizard({ restaurant: r, items, onChanged, onSubmitted }: {
  restaurant: PortalRestaurant; items: PortalItem[]; onChanged: () => Promise<void>; onSubmitted: () => void;
}) {
  const firstStep = !r.name ? (r.businessType && r.businessType !== 'restaurante' ? 1 : 0) : !r.lat ? 2 : !r.coverUrl || !r.logoUrl ? 3 : items.length < 1 ? 4 : 5;
  const [step, setStep] = useState(firstStep);
  const [typeId, setTypeId] = useState(r.name ? r.businessType || 'restaurante' : r.businessType && r.businessType !== 'restaurante' ? r.businessType : '');
  const [form, setForm] = useState({
    name: r.name || '', businessLabel: r.businessLabel || '', category: r.category || '', description: r.description || '', hours: r.hours || '',
    prepMinutes: r.prepMinutes || 20, phone: r.phone || '', address: r.address || '',
  });
  const [loc, setLoc] = useState<{ lat: number; lng: number } | null>(r.lat ? { lat: r.lat, lng: r.lng } : null);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [editing, setEditing] = useState<PortalItem | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const bt = businessType(typeId);
  const set = (k: keyof typeof form, v: string | number) => setForm((f) => ({ ...f, [k]: v }));

  const save = async (extra: Record<string, unknown> = {}) => {
    setBusy(true); setErr('');
    const res = await portalApi('/api/restaurant/me', { action: 'saveProfile', profile: { ...form, businessType: typeId, lat: loc?.lat, lng: loc?.lng, ...extra } });
    setBusy(false);
    if (!res.ok) { setErr(res.error || 'No se pudo guardar.'); return false; }
    await onChanged();
    return true;
  };
  const next = async (valid: string, saveFirst = true) => {
    if (valid) return setErr(valid);
    setErr('');
    if (saveFirst && !(await save())) return;
    setStep((s) => s + 1);
    window.scrollTo?.(0, 0);
  };
  const back = () => { setErr(''); setEditing(null); setStep((s) => Math.max(0, s - 1)); };

  const useGps = () => {
    if (!navigator.geolocation) return setErr('Tu teléfono no permite usar el GPS. Marca tu local en el mapa.');
    setGpsBusy(true); setErr('');
    navigator.geolocation.getCurrentPosition(
      (p) => { setLoc({ lat: p.coords.latitude, lng: p.coords.longitude }); setGpsBusy(false); },
      () => { setGpsBusy(false); setErr('No pudimos tomar tu ubicación. Activa el GPS y el permiso, o toca el mapa para marcar tu local.'); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };

  const setPhoto = async (field: 'cover' | 'logo', data: string) => {
    setErr('');
    const res = await portalApi('/api/restaurant/me', { action: 'setPhoto', field, data });
    if (!res.ok) return setErr(res.error || 'No se pudo subir la foto.');
    await onChanged();
  };

  const submit = async () => {
    setBusy(true); setErr('');
    const res = await portalApi('/api/restaurant/me', { action: 'submit' });
    setBusy(false);
    if (!res.ok) return setErr(res.error || 'No se pudo enviar.');
    onSubmitted();
  };

  const missing = missingForSubmit({ ...r, name: form.name || r.name, address: form.address || r.address, lat: loc?.lat, lng: loc?.lng }, items.length);

  if (editing) {
    return (
      <div className="space-y-5">
        <button onClick={() => setEditing(null)} className="flex h-11 items-center gap-1 text-[15px] font-semibold text-gold-light"><ChevronLeft className="h-5 w-5" /> Volver</button>
        <h2 className="font-display text-2xl font-bold text-white">{editing === 'new' ? `Nuevo ${bt.thing}` : 'Editar'}</h2>
        <ItemEditor item={editing === 'new' ? undefined : editing} businessTypeId={typeId} existingCategories={[...new Set(items.map((i) => i.category))]}
          onCancel={() => setEditing(null)} onSaved={async () => { setEditing(null); await onChanged(); }} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-2 flex items-center justify-between text-[15px] font-semibold text-text-secondary">
          <span>Paso {step + 1} de {STEPS.length} · <span className="text-white">{STEPS[step]}</span></span>
        </div>
        <div className="flex gap-1.5" aria-hidden>
          {STEPS.map((_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= step ? 'bg-gold-primary' : 'bg-white/12'}`} />)}
        </div>
      </div>

      {r.status === 'REJECTED' && (
        <div className="rounded-2xl border border-gold-primary/30 bg-gold-primary/10 p-4 text-[15px] text-gold-light">
          <p className="font-bold">Necesitamos que corrijas algo:</p>
          <p className="mt-1 text-white/90">{r.rejectReason || 'Revisa tus datos y vuelve a enviar.'}</p>
        </div>
      )}

      {step === 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-bold text-white">¿Qué tipo de negocio tienes?</h2>
          <div className="grid grid-cols-2 gap-3">
            {BUSINESS_TYPES.map((t) => (
              <button key={t.id} type="button" onClick={() => { setTypeId(t.id); setErr(''); }}
                className={`flex min-h-[92px] flex-col items-center justify-center gap-1.5 rounded-2xl border-2 px-2 py-3 text-center active:scale-[0.98] ${typeId === t.id ? 'border-gold-primary bg-gold-primary/12' : 'border-white/10 bg-surface-2'}`}>
                <span className="text-3xl" aria-hidden>{t.emoji}</span>
                <span className="text-[15px] font-bold leading-tight text-white">{t.label}</span>
              </button>
            ))}
          </div>
          <ErrorNote text={err} />
          <BigButton onClick={() => { if (!typeId) return setErr('Toca el tipo de negocio que tienes.'); setErr(''); setStep(1); }}>Continuar</BigButton>
        </section>
      )}

      {step === 1 && (
        <section className="space-y-5">
          <h2 className="font-display text-2xl font-bold text-white">Cuéntanos de tu {bt.label.toLowerCase()}</h2>
          <Field label="Nombre del negocio"><input className={inputCls} value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={60} placeholder={bt.kind === 'RESTAURANT' ? 'Ej: Pollos El Rey' : 'Ej: ' + bt.label + ' San Jorge'} /></Field>
          {typeId === 'otro' && <Field label="¿Qué vendes?" hint="Ej: Ferretería, Papelería, Flores…"><input className={inputCls} value={form.businessLabel} onChange={(e) => set('businessLabel', e.target.value)} maxLength={30} /></Field>}
          {bt.kind === 'RESTAURANT' && (
            <Field label="Categoría principal" hint="Así te encuentran los clientes en los filtros.">
              <select className={inputCls} value={form.category} onChange={(e) => set('category', e.target.value)}>
                {DELIVERY_CATEGORIES.filter((c) => c !== 'Todos').map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
          )}
          <Field label="Frase corta (opcional)" hint="Una línea para que los clientes te conozcan."><input className={inputCls} value={form.description} onChange={(e) => set('description', e.target.value)} maxLength={160} placeholder="Ej: El pollo más crocante de Riberalta" /></Field>
          <Field label="Horario de atención" hint="Ej: Lunes a sábado 11:00 a 22:00"><input className={inputCls} value={form.hours} onChange={(e) => set('hours', e.target.value)} maxLength={40} /></Field>
          <div>
            <span className="mb-2 block text-[15px] font-semibold text-white">¿Cuánto tardas en preparar un pedido?</span>
            <div className="flex flex-wrap gap-2">
              {PREP.map((m) => (
                <button key={m} type="button" onClick={() => set('prepMinutes', m)}
                  className={`h-12 rounded-full border px-5 text-[16px] ${form.prepMinutes === m ? 'border-gold-primary bg-gold-primary/15 font-bold text-gold-light' : 'border-white/12 text-white/85'}`}>{m} min</button>
              ))}
            </div>
          </div>
          <Field label="Celular del negocio" hint="Es donde te llamará el repartidor.">
            <input className={inputCls} value={form.phone} onChange={(e) => set('phone', e.target.value)} inputMode="tel" placeholder="7XXXXXXX" />
          </Field>
          <ErrorNote text={err} />
          <div className="space-y-3">
            <BigButton busy={busy} onClick={() => next(form.name.trim().length < 2 ? 'Escribe el nombre de tu negocio.' : typeId === 'otro' && form.businessLabel.trim().length < 2 ? 'Escribe qué vendes.' : '')}>Continuar</BigButton>
            <BigButton tone="ghost" onClick={back}>Atrás</BigButton>
          </div>
        </section>
      )}

      {step === 2 && (
        <section className="space-y-5">
          <h2 className="font-display text-2xl font-bold text-white">¿Dónde está tu local?</h2>
          <p className="text-[16px] text-text-secondary">Si estás ahora en tu local, toca el botón. Los repartidores usarán este punto para llegar.</p>
          <BigButton tone="ghost" onClick={useGps} busy={gpsBusy}><LocateFixed className="h-5 w-5" /> Estoy en mi local (usar GPS)</BigButton>
          <div className="h-72 overflow-hidden rounded-2xl border border-white/10">
            <PickerMap value={loc} onChange={(lat, lng) => setLoc({ lat, lng })} />
          </div>
          <p className="text-sm text-text-secondary">{loc ? '✅ Punto marcado. Puedes tocar el mapa o arrastrar el punto para ajustarlo.' : 'Toca el mapa para marcar dónde está tu local.'}</p>
          <Field label="Dirección o referencia" hint="Ej: Calle Sucre esq. Beni, frente a la plaza">
            <input className={inputCls} value={form.address} onChange={(e) => set('address', e.target.value)} maxLength={120} />
          </Field>
          <ErrorNote text={err} />
          <div className="space-y-3">
            <BigButton busy={busy} onClick={() => next(!loc ? 'Marca la ubicación de tu local.' : form.address.trim().length < 3 ? 'Escribe la dirección o una referencia.' : '')}>Continuar</BigButton>
            <BigButton tone="ghost" onClick={back}>Atrás</BigButton>
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="space-y-6">
          <h2 className="font-display text-2xl font-bold text-white">Las fotos de tu negocio</h2>
          <PhotoPicker title="1. Tu local por fuera" hint="Párate afuera y toma una foto donde se vea la fachada." value={r.coverUrl} onPick={(d) => setPhoto('cover', d)} />
          <PhotoPicker title="2. Tu logo" shape="square" maxSide={700} maxBytes={120_000} value={r.logoUrl}
            hint="¿No tienes logo? Toma una foto cerca del nombre de tu negocio (el letrero, la pared o el menú)." onPick={(d) => setPhoto('logo', d)} />
          <ErrorNote text={err} />
          <div className="space-y-3">
            <BigButton onClick={() => next(!r.coverUrl ? 'Sube la foto de tu local por fuera.' : !r.logoUrl ? 'Sube tu logo o una foto de tu letrero.' : '', false)}>Continuar</BigButton>
            <BigButton tone="ghost" onClick={back}>Atrás</BigButton>
          </div>
        </section>
      )}

      {step === 4 && (
        <section className="space-y-5">
          <h2 className="font-display text-2xl font-bold text-white">Tus productos</h2>
          <p className="text-[16px] text-text-secondary">Agrega al menos 1 para enviar tu negocio. Después podrás agregar todos los que quieras.</p>
          <div className="space-y-2.5">
            {items.map((i) => (
              <button key={i.id} type="button" onClick={() => setEditing(i)} className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-surface-2 p-3 text-left">
                {i.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={i.photo} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                ) : <span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-white/5 text-2xl">{bt.emoji}</span>}
                <span className="min-w-0 flex-1"><span className="block truncate text-[16px] font-bold text-white">{i.name}</span><span className="text-[15px] text-gold-light">{fmtBs(i.price)}</span></span>
                <Pencil className="h-5 w-5 shrink-0 text-text-secondary" aria-hidden />
              </button>
            ))}
          </div>
          <BigButton tone={items.length ? 'ghost' : 'gold'} onClick={() => setEditing('new')}><Plus className="h-5 w-5" /> Agregar {bt.thing}</BigButton>
          <ErrorNote text={err} />
          <div className="space-y-3">
            {items.length > 0 && <BigButton onClick={() => { setErr(''); setStep(5); window.scrollTo?.(0, 0); }}>Continuar</BigButton>}
            <BigButton tone="ghost" onClick={back}>Atrás</BigButton>
          </div>
        </section>
      )}

      {step === 5 && (
        <section className="space-y-5">
          <h2 className="font-display text-2xl font-bold text-white">Todo listo para enviar</h2>
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-surface-2">
            {r.coverUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={r.coverUrl} alt="" className="h-40 w-full object-cover" />
            )}
            <div className="space-y-1 p-4">
              <p className="font-display text-xl font-bold text-white">{form.name || r.name}</p>
              <p className="text-[15px] text-text-secondary">{bt.emoji} {bt.id === 'otro' ? form.businessLabel : bt.label} · {form.address || r.address}</p>
              <p className="text-[15px] text-text-secondary">{items.length} {items.length === 1 ? 'producto' : 'productos'} · Preparación {form.prepMinutes} min</p>
            </div>
          </div>
          {missing.length > 0 ? (
            <ErrorNote text={`Todavía falta: ${missing.join(', ')}.`} />
          ) : (
            <p className="flex items-start gap-2 rounded-2xl border border-emerald-400/25 bg-emerald-400/10 p-4 text-[15px] text-emerald-200"><Check className="mt-0.5 h-5 w-5 shrink-0" /> Revisaremos tu información y tu negocio estará publicado muy pronto. Es gratis.</p>
          )}
          <ErrorNote text={err} />
          <div className="space-y-3">
            <BigButton onClick={submit} busy={busy} disabled={missing.length > 0}>Enviar mi negocio</BigButton>
            <BigButton tone="ghost" onClick={back}>Atrás</BigButton>
          </div>
        </section>
      )}
    </div>
  );
}
