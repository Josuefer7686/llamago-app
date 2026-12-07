'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, ChevronDown, ClipboardPaste, Download, ExternalLink, KeyRound, Upload, X } from 'lucide-react';
import { AD_PLANS, bs, type AdPlan } from '@/lib/delivery';
import { businessType } from '@/lib/business';
import { compressToLimit } from '@/lib/imageUtils';

type Photo = { id: string; label: string; url: string; state: string; field: 'cover' | 'logo' | 'item'; itemId?: string };
type Item = { id: string; name: string; price: number; photo: string; photoState: string };
type Req = {
  id: string; name: string; status: 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED'; businessType?: string; businessLabel?: string; ownerName?: string; phone?: string;
  address?: string; description?: string; hours?: string; lat: number; lng: number; coverUrl?: string; logoUrl?: string; rejectReason?: string;
  photoStates?: { cover?: string; logo?: string }; submittedAtMs?: number; createdAtMs?: number; items: Item[];
};
type AdReq = { id: string; restaurantId: string; restaurantName: string; phone: string; plan: AdPlan; weeks: number; amount: number; createdAtMs: number };

const STATUS: Record<Req['status'], { label: string; cls: string }> = {
  PENDING: { label: 'Por revisar', cls: 'bg-gold-primary/15 text-gold-light border-gold-primary/30' },
  APPROVED: { label: 'Publicado', cls: 'bg-emerald-400/12 text-emerald-300 border-emerald-400/25' },
  DRAFT: { label: 'Registrándose', cls: 'bg-white/5 text-text-secondary border-white/10' },
  REJECTED: { label: 'Rechazado', cls: 'bg-rose-400/12 text-rose-300 border-rose-400/25' },
};

async function api(method: 'GET' | 'POST', body?: unknown) {
  const r = await fetch('/api/admin/restaurant-requests', {
    method, cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401) throw new Error('UNAUTHORIZED');
  return r.json();
}

const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function photosOf(r: Req): Photo[] {
  const list: Photo[] = [];
  if (r.coverUrl) list.push({ id: 'cover', label: 'Local por fuera', url: r.coverUrl, state: r.photoStates?.cover || 'ORIGINAL', field: 'cover' });
  if (r.logoUrl) list.push({ id: 'logo', label: 'Logo / letrero', url: r.logoUrl, state: r.photoStates?.logo || 'ORIGINAL', field: 'logo' });
  for (const i of r.items) if (i.photo) list.push({ id: i.id, label: i.name, url: i.photo, state: i.photoState || 'ORIGINAL', field: 'item', itemId: i.id });
  return list;
}

async function download(url: string, name: string) {
  const blob = await (await fetch(url)).blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `${name}.jpg`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function PhotoCard({ p, restaurant, onChanged, onErr }: { p: Photo; restaurant: Req; onChanged: () => void; onErr: (e: string) => void }) {
  const [busy, setBusy] = useState(false);
  const ready = p.state === 'ENHANCED';
  const upload = async (f?: File | Blob | null) => {
    if (!f) return;
    setBusy(true); onErr('');
    try {
      const file = f instanceof File ? f : new File([f], 'clipboard.png', { type: f.type || 'image/png' });
      const data = await compressToLimit(file, 1400, 300_000);
      const res = await api('POST', { action: 'replacePhoto', id: restaurant.id, field: p.field, itemId: p.itemId, data });
      if (!res.ok) onErr(res.error || 'No se pudo subir.'); else onChanged();
    } catch (e) { onErr((e as Error).message === 'UNAUTHORIZED' ? 'Sesión vencida.' : 'No se pudo usar esa foto.'); }
    setBusy(false);
  };
  const paste = async () => {
    onErr('');
    if (!navigator.clipboard?.read) {
      onErr('Haz clic en esta tarjeta y presiona Ctrl+V para pegar la imagen.');
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          await upload(await item.getType(imgType));
          return;
        }
      }
      onErr('No hay una imagen copiada en el portapapeles.');
    } catch {
      onErr('Haz clic en la tarjeta y presiona Ctrl+V para pegar.');
    }
  };
  const onCardPaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        void upload(item.getAsFile());
        return;
      }
    }
  };
  return (
    <div onPaste={onCardPaste} tabIndex={0} className="w-40 shrink-0 rounded-xl border border-white/10 bg-surface-2 p-2 outline-none focus:border-gold-primary/60">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={p.url} alt={p.label} className="h-28 w-full rounded-lg object-cover" />
      <p className="mt-1.5 truncate text-[13px] font-semibold text-white" title={p.label}>{p.label}</p>
      <p className={`text-xs font-semibold ${ready ? 'text-emerald-300' : 'text-gold-light'}`}>{ready ? 'Mejorada ✓' : 'Por mejorar'}</p>
      <div className="mt-2 flex gap-1">
        <button onClick={() => download(p.url, `${slug(restaurant.name)}-${slug(p.label)}`)} title="Descargar" className="grid h-9 flex-1 place-items-center rounded-lg border border-white/12 text-white hover:bg-white/5"><Download className="h-4 w-4" /></button>
        <button onClick={() => void paste()} disabled={busy} title="Pegar imagen del portapapeles (o Ctrl+V)" className={`grid h-9 flex-1 place-items-center rounded-lg border border-gold-primary/40 bg-gold-primary/10 text-gold-light hover:bg-gold-primary/20 ${busy ? 'opacity-50' : ''}`}><ClipboardPaste className="h-4 w-4" /></button>
        <label title="Subir la foto mejorada" className={`grid h-9 flex-1 cursor-pointer place-items-center rounded-lg border border-gold-primary/40 text-gold-light hover:bg-gold-primary/10 ${busy ? 'opacity-50' : ''}`}>
          <Upload className="h-4 w-4" />
          <input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {!ready && (
          <button onClick={async () => { await api('POST', { action: 'markEnhanced', id: restaurant.id, field: p.field, itemId: p.itemId }); onChanged(); }} title="Está bien así: marcar como lista" className="grid h-9 flex-1 place-items-center rounded-lg border border-white/12 text-emerald-300 hover:bg-white/5"><Check className="h-4 w-4" /></button>
        )}
      </div>
    </div>
  );
}

function Card({ r, open, onToggle, onChanged, onUnauthorized }: { r: Req; open: boolean; onToggle: () => void; onChanged: () => void; onUnauthorized: () => void }) {
  const bt = businessType(r.businessType);
  const photos = photosOf(r);
  const pending = photos.filter((p) => p.state !== 'ENHANCED').length;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [temp, setTemp] = useState('');
  const st = STATUS[r.status];

  const act = async (body: Record<string, unknown>) => {
    setBusy(true); setErr('');
    try {
      const res = await api('POST', { id: r.id, ...body });
      if (!res.ok) setErr(res.error || 'No se pudo.'); else { onChanged(); return res; }
    } catch (e) { if ((e as Error).message === 'UNAUTHORIZED') onUnauthorized(); else setErr('No se pudo conectar.'); }
    finally { setBusy(false); }
    return null;
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-surface">
      <button onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 p-4 text-left">
        {r.logoUrl || r.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={r.logoUrl || r.coverUrl} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
        ) : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-white/5 text-2xl">{bt.emoji}</span>}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px] font-bold text-white">{r.name || '(sin nombre todavía)'}</span>
          <span className="block truncate text-sm text-text-secondary">{bt.emoji} {r.businessType === 'otro' ? r.businessLabel : bt.label} · {r.ownerName} · +591 {r.phone}</span>
        </span>
        {pending > 0 && r.status !== 'DRAFT' && <span className="shrink-0 rounded-md border border-gold-primary/30 bg-gold-primary/10 px-2 py-0.5 text-xs font-semibold text-gold-light">{pending} fotos por mejorar</span>}
        <span className={`shrink-0 rounded-md border px-2 py-0.5 text-xs font-semibold ${st.cls}`}>{st.label}</span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-text-secondary transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="space-y-5 border-t border-white/8 p-4">
          <dl className="grid gap-x-6 gap-y-1.5 text-[15px] sm:grid-cols-2">
            <div><dt className="inline text-text-secondary">Dirección: </dt><dd className="inline text-white">{r.address || '—'}</dd></div>
            <div><dt className="inline text-text-secondary">Horario: </dt><dd className="inline text-white">{r.hours || '—'}</dd></div>
            <div className="sm:col-span-2"><dt className="inline text-text-secondary">Frase: </dt><dd className="inline text-white">{r.description || '—'}</dd></div>
            {r.lat ? (
              <div className="sm:col-span-2"><a className="inline-flex items-center gap-1 font-semibold text-sky-300 hover:underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${r.lat},${r.lng}`}>Ver ubicación en el mapa <ExternalLink className="h-4 w-4" /></a></div>
            ) : null}
            {r.submittedAtMs && <div><dt className="inline text-text-secondary">Enviado: </dt><dd className="inline text-white">{new Date(r.submittedAtMs).toLocaleString('es-BO')}</dd></div>}
            {r.rejectReason && <div className="sm:col-span-2"><dt className="inline text-rose-300">Motivo del rechazo: </dt><dd className="inline text-white">{r.rejectReason}</dd></div>}
          </dl>

          <section>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[15px] font-bold text-white">Fotos ({photos.length})</h3>
              {photos.length > 0 && (
                <button className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/12 px-3 text-sm font-semibold text-white hover:bg-white/5"
                  onClick={async () => { for (const p of photos) { await download(p.url, `${slug(r.name)}-${slug(p.label)}`); await new Promise((x) => setTimeout(x, 350)); } }}>
                  <Download className="h-4 w-4" /> Descargar todas
                </button>
              )}
            </div>
            <p className="mb-2 text-sm text-text-secondary">Descarga, mejora la foto y súbela con <Upload className="inline h-3.5 w-3.5" />. Reemplaza la del dueño. Con ✓ la marcas lista sin cambiarla.</p>
            {photos.length === 0 ? <p className="text-sm text-text-secondary">Todavía no subió fotos.</p> : (
              <div className="flex gap-3 overflow-x-auto pb-2">
                {photos.map((p) => <PhotoCard key={p.id} p={p} restaurant={r} onChanged={onChanged} onErr={setErr} />)}
              </div>
            )}
          </section>

          <section>
            <h3 className="mb-2 text-[15px] font-bold text-white">Productos ({r.items.length})</h3>
            <ul className="grid gap-x-6 gap-y-1 text-[15px] sm:grid-cols-2">
              {r.items.map((i) => <li key={i.id} className="flex justify-between gap-3"><span className="truncate text-white">{i.name}</span><span className="shrink-0 text-gold-light">{bs(i.price)}</span></li>)}
              {r.items.length === 0 && <li className="text-text-secondary">Sin productos todavía.</li>}
            </ul>
          </section>

          {err && <p role="alert" className="text-sm text-rose-300">{err}</p>}
          {temp && <p className="rounded-xl border border-gold-primary/30 bg-gold-primary/10 p-3 text-[15px] text-gold-light">Contraseña temporal: <b className="font-mono text-white">{temp}</b>. Envíasela por WhatsApp a +591 {r.phone} (que la cambie en “Mi negocio”).</p>}

          {rejecting ? (
            <div className="space-y-2">
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="¿Qué debe corregir? (el dueño lo verá)" maxLength={200}
                className="h-11 w-full rounded-xl border border-white/10 bg-surface-2 px-3 text-[15px] text-white focus:border-gold-primary/60 focus:outline-none" />
              <div className="flex gap-2">
                <button disabled={busy} onClick={async () => { if (await act({ action: 'reject', reason })) setRejecting(false); }} className="h-10 rounded-xl bg-rose-500 px-4 text-sm font-bold text-white disabled:opacity-50">Rechazar</button>
                <button onClick={() => setRejecting(false)} className="h-10 rounded-xl border border-white/12 px-4 text-sm text-white">Cancelar</button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {(r.status === 'PENDING' || r.status === 'REJECTED') && <button disabled={busy} onClick={() => act({ action: 'approve' })} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-black disabled:opacity-50"><Check className="h-4 w-4" /> Aprobar y publicar</button>}
              {r.status === 'PENDING' && <button disabled={busy} onClick={() => setRejecting(true)} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-rose-400/30 px-4 text-sm font-bold text-rose-300"><X className="h-4 w-4" /> Pedir correcciones</button>}
              <button disabled={busy} onClick={async () => { const x = await act({ action: 'resetPassword' }); if (x) setTemp(x.password); }} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/12 px-4 text-sm font-semibold text-white"><KeyRound className="h-4 w-4" /> Restablecer contraseña</button>
            </div>
          )}
          {r.status === 'APPROVED' && <p className="text-sm text-text-secondary">Ya está publicado. Para ocultarlo, cerrarlo o activar publicidad usa <b>Restaurantes, tiendas y menú</b>.</p>}
        </div>
      )}
    </div>
  );
}

export function RestaurantRequests({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [list, setList] = useState<Req[] | null>(null);
  const [ads, setAds] = useState<AdReq[]>([]);
  const [openId, setOpenId] = useState('');
  const [tab, setTab] = useState<'pending' | 'photos' | 'all'>('pending');
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      const j = await api('GET');
      if (j.ok) { setList(j.restaurants); setAds(j.adRequests); setErr(''); } else setErr(j.error || 'No se pudo cargar.');
    } catch (e) { if ((e as Error).message === 'UNAUTHORIZED') onUnauthorized(); else setErr('No se pudo conectar.'); }
  }, [onUnauthorized]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
  useEffect(() => { void load(); }, [load]);

  const byRecent = (a: Req, b: Req) => (b.submittedAtMs || b.createdAtMs || 0) - (a.submittedAtMs || a.createdAtMs || 0);
  const pending = (list || []).filter((r) => r.status === 'PENDING').sort(byRecent);
  const toEnhance = (list || []).filter((r) => r.status !== 'DRAFT' && photosOf(r).some((p) => p.state !== 'ENHANCED')).sort(byRecent);
  const shown = tab === 'pending' ? pending : tab === 'photos' ? toEnhance : [...(list || [])].sort(byRecent);

  const tabBtn = (id: typeof tab, label: string, n: number) => (
    <button key={id} onClick={() => setTab(id)} aria-pressed={tab === id}
      className={`h-10 rounded-xl px-4 text-sm font-bold ${tab === id ? 'bg-gold-primary text-black' : 'bg-surface-2 text-white/85 hover:bg-white/10'}`}>{label}{n > 0 && <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${tab === id ? 'bg-black/20' : 'bg-gold-primary/20 text-gold-light'}`}>{n}</span>}</button>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">Negocios nuevos</h1>
        <p className="mt-1 text-[15px] text-text-secondary">Los que se registran solos en <b className="text-white">/restaurante</b>. Revisa, mejora las fotos y aprueba para publicarlos.</p>
      </div>

      {ads.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-gold-primary/30 bg-gold-primary/[0.07] p-4">
          <h2 className="text-[15px] font-bold text-gold-light">📣 Piden publicidad ({ads.length})</h2>
          {ads.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 text-[15px]">
              <span className="text-white"><b>{a.restaurantName}</b> · plan {AD_PLANS[a.plan]?.label} × {a.weeks} sem. = <b className="text-gold-light">{bs(a.amount)}</b> · WhatsApp +591 {a.phone}</span>
              <span className="flex gap-2">
                <button onClick={async () => {
                  if (!confirm(`¿Ya cobraste ${bs(a.amount)} a ${a.restaurantName}? Se activará el plan ${AD_PLANS[a.plan]?.label} por ${a.weeks} semana(s).`)) return;
                  const r = await fetch('/api/admin/delivery', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'setPlan', id: a.restaurantId, plan: a.plan, weeks: a.weeks }) }).then((x) => x.json());
                  if (!r.ok) return setErr(r.error || 'No se pudo activar.');
                  await api('POST', { action: 'closeAdRequest', id: a.id }); void load();
                }} className="h-9 rounded-lg bg-gold-primary px-3 text-sm font-bold text-black">Ya cobré: activar</button>
                <button onClick={async () => { await api('POST', { action: 'closeAdRequest', id: a.id }); void load(); }} className="h-9 rounded-lg border border-white/12 px-3 text-sm text-white">Descartar</button>
              </span>
            </div>
          ))}
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        {tabBtn('pending', 'Por revisar', pending.length)}
        {tabBtn('photos', 'Fotos por mejorar', toEnhance.length)}
        {tabBtn('all', 'Todos', (list || []).length)}
      </div>
      {err && <p role="alert" className="text-rose-300">{err}</p>}
      {list === null && !err && <p className="text-text-secondary">Cargando…</p>}
      {list && shown.length === 0 && <p className="rounded-2xl border border-dashed border-white/12 p-8 text-center text-text-secondary">{tab === 'pending' ? 'No hay negocios esperando revisión.' : tab === 'photos' ? 'No hay fotos por mejorar. 🎉' : 'Todavía no se registró ningún negocio.'}</p>}
      <div className="space-y-3">
        {shown.map((r) => <Card key={r.id} r={r} open={openId === r.id} onToggle={() => setOpenId(openId === r.id ? '' : r.id)} onChanged={load} onUnauthorized={onUnauthorized} />)}
      </div>
    </div>
  );
}
