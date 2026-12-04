'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { Check, LocateFixed, LogOut } from 'lucide-react';
import { DELIVERY_CATEGORIES } from '@/lib/delivery';
import { businessType } from '@/lib/business';
import { BigButton, ErrorNote, Field, PhotoPicker, inputCls, portalApi, type PortalRestaurant } from './ui';

const PickerMap = dynamic(() => import('@/components/admin/PlacePickerMap'), { ssr: false, loading: () => <div className="grid h-full place-items-center text-sm text-text-secondary">Cargando mapa…</div> });

export function BusinessTab({ restaurant: r, ownerPhone, onChanged, onLogout }: { restaurant: PortalRestaurant; ownerPhone: string; onChanged: () => Promise<void>; onLogout: () => void }) {
  const bt = businessType(r.businessType);
  const [f, setF] = useState({ name: r.name, description: r.description || '', hours: r.hours || '', prepMinutes: String(r.prepMinutes || 20), minOrder: String(r.minOrder || ''), phone: r.phone || '', address: r.address || '' });
  const [category, setCategory] = useState(r.category);
  const [loc, setLoc] = useState({ lat: r.lat, lng: r.lng });
  const [showMap, setShowMap] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [pw, setPw] = useState({ old: '', next: '' });
  const [pwMsg, setPwMsg] = useState('');
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    setBusy(true); setErr(''); setMsg('');
    const res = await portalApi('/api/restaurant/me', { action: 'saveProfile', profile: { ...f, prepMinutes: Number(f.prepMinutes), businessType: bt.id, businessLabel: r.businessLabel, category, lat: loc.lat, lng: loc.lng } });
    setBusy(false);
    if (!res.ok) return setErr(res.error || 'No se pudo guardar.');
    setMsg('✅ Cambios guardados'); await onChanged();
  };
  const gps = () => navigator.geolocation?.getCurrentPosition((p) => setLoc({ lat: p.coords.latitude, lng: p.coords.longitude }), () => setErr('No pudimos tomar tu ubicación. Marca el punto en el mapa.'), { enableHighAccuracy: true, timeout: 15000 });
  const photo = async (field: 'cover' | 'logo', data: string) => {
    const res = await portalApi('/api/restaurant/me', { action: 'setPhoto', field, data });
    if (!res.ok) setErr(res.error || 'No se pudo subir la foto.'); else await onChanged();
  };
  const changePw = async () => {
    setPwMsg('');
    const res = await portalApi('/api/restaurant/me', { action: 'changePassword', oldPassword: pw.old, newPassword: pw.next });
    setPwMsg(res.ok ? '✅ Contraseña cambiada' : res.error || 'No se pudo cambiar.');
    if (res.ok) setPw({ old: '', next: '' });
  };
  const logout = async () => { await portalApi('/api/restaurant/auth', { action: 'logout' }); onLogout(); };

  return (
    <div className="space-y-7">
      <h2 className="font-display text-2xl font-bold text-white">Mi negocio</h2>

      <section className="space-y-5">
        <PhotoPicker title="Tu local por fuera" value={r.coverUrl} onPick={(d) => photo('cover', d)} />
        <PhotoPicker title="Tu logo" shape="square" maxSide={700} maxBytes={120_000} value={r.logoUrl} onPick={(d) => photo('logo', d)} />
      </section>

      <section className="space-y-5">
        <Field label="Nombre del negocio"><input className={inputCls} value={f.name} maxLength={60} onChange={(e) => set('name', e.target.value)} /></Field>
        {bt.kind === 'RESTAURANT' && (
          <Field label="Categoría principal">
            <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)}>
              {DELIVERY_CATEGORIES.filter((c) => c !== 'Todos').map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
        )}
        <Field label="Frase corta"><input className={inputCls} value={f.description} maxLength={160} onChange={(e) => set('description', e.target.value)} /></Field>
        <Field label="Horario"><input className={inputCls} value={f.hours} maxLength={40} onChange={(e) => set('hours', e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Preparación (min)"><input className={inputCls} value={f.prepMinutes} inputMode="numeric" onChange={(e) => set('prepMinutes', e.target.value)} /></Field>
          <Field label="Pedido mínimo (Bs)"><input className={inputCls} value={f.minOrder} inputMode="decimal" placeholder="Sin mínimo" onChange={(e) => set('minOrder', e.target.value)} /></Field>
        </div>
        <Field label="Celular del negocio"><input className={inputCls} value={f.phone} inputMode="tel" onChange={(e) => set('phone', e.target.value)} /></Field>
        <Field label="Dirección o referencia"><input className={inputCls} value={f.address} maxLength={120} onChange={(e) => set('address', e.target.value)} /></Field>
        <div>
          <BigButton tone="ghost" onClick={() => setShowMap((s) => !s)}>{showMap ? 'Ocultar mapa' : 'Cambiar ubicación en el mapa'}</BigButton>
          {showMap && (
            <div className="mt-3 space-y-3">
              <BigButton tone="ghost" onClick={gps}><LocateFixed className="h-5 w-5" /> Estoy en mi local (usar GPS)</BigButton>
              <div className="h-72 overflow-hidden rounded-2xl border border-white/10"><PickerMap value={loc.lat ? loc : null} onChange={(lat, lng) => setLoc({ lat, lng })} /></div>
            </div>
          )}
        </div>
        <ErrorNote text={err} />
        {msg && <p className="flex items-center gap-2 text-[15px] font-semibold text-emerald-300"><Check className="h-5 w-5" /> {msg.replace('✅ ', '')}</p>}
        <BigButton onClick={save} busy={busy}>Guardar cambios</BigButton>
      </section>

      <section className="space-y-4 rounded-2xl bg-surface-2 p-4">
        <h3 className="text-[17px] font-bold text-white">Cambiar contraseña</h3>
        <p className="text-sm text-text-secondary">Entras con tu celular +591 {ownerPhone}.</p>
        <input className={inputCls} type="password" autoComplete="current-password" placeholder="Contraseña actual" value={pw.old} onChange={(e) => setPw((p) => ({ ...p, old: e.target.value }))} />
        <input className={inputCls} type="password" autoComplete="new-password" placeholder="Contraseña nueva (mín. 6)" value={pw.next} onChange={(e) => setPw((p) => ({ ...p, next: e.target.value }))} />
        {pwMsg && <p className="text-[15px] text-white">{pwMsg}</p>}
        <BigButton tone="ghost" onClick={changePw} disabled={!pw.old || pw.next.length < 6}>Cambiar contraseña</BigButton>
      </section>

      <BigButton tone="danger" onClick={logout}><LogOut className="h-5 w-5" /> Cerrar sesión</BigButton>
    </div>
  );
}
