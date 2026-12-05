'use client';

import { useEffect, useState } from 'react';
import { Star, X } from 'lucide-react';
import { auth } from '@/lib/firebase';
import { haptics } from '@/utils/haptics';

interface Notice { id: string; kind: string; title: string; text: string; driverName: string }

async function call(method: 'GET' | 'POST', body?: unknown) {
  const t = await auth.currentUser?.getIdToken();
  if (!t) return null;
  return fetch('/api/notices', {
    method, cache: 'no-store',
    headers: { Authorization: `Bearer ${t}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).then((r) => r.json()).catch(() => null);
}

/** Recuadro único que el equipo le deja a una persona (p. ej. calificar a un conductor). Sale al abrir la app. */
export function NoticeHost() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    const t = setTimeout(async () => {
      const j = await call('GET');
      // eslint-disable-next-line react-hooks/set-state-in-effect -- aviso pendiente al abrir
      if (alive && j?.ok && j.notices?.[0]) setNotice(j.notices[0]);
    }, 2500);
    return () => { alive = false; clearTimeout(t); };
  }, []);

  if (!notice) return null;
  const rate = notice.kind === 'RATE_DRIVER';

  const send = async () => {
    setBusy(true); setErr('');
    const j = await call('POST', { id: notice.id, action: 'rate', rating: stars, comment });
    setBusy(false);
    if (j?.ok) { haptics.success(); setNotice(null); } else setErr(j?.error || 'No se pudo enviar. Intenta de nuevo.');
  };
  const close = async () => { setNotice(null); await call('POST', { id: notice.id, action: 'dismiss' }); };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-background/80 px-5 backdrop-blur-md" role="dialog" aria-modal="true">
      <div className="relative w-full max-w-[400px] rounded-3xl border border-white/10 bg-surface p-6 text-white shadow-2xl">
        <button type="button" onClick={close} aria-label="Cerrar" className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-full text-white/60 active:scale-95"><X className="h-5 w-5" /></button>
        <div className="mb-3 text-4xl" aria-hidden>💛</div>
        <h2 className="pr-8 font-display text-xl font-bold">{notice.title}</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-white/75">{notice.text}</p>
        {rate && (
          <>
            <div className="mt-5 flex justify-center gap-1.5" role="radiogroup" aria-label="Estrellas">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} estrellas`} onClick={() => { setStars(n); haptics.selection(); }} className="grid h-12 w-12 place-items-center active:scale-90">
                  <Star className={`h-9 w-9 ${n <= stars ? 'fill-gold-primary text-gold-primary' : 'text-white/25'}`} />
                </button>
              ))}
            </div>
            <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={200} rows={3} placeholder={`Comentario para ${notice.driverName || 'el conductor'} (opcional)`}
              className="mt-4 w-full resize-none rounded-2xl border border-white/12 bg-surface-2 p-3 text-[16px] text-white placeholder:text-white/35 focus:border-gold-primary/70 focus:outline-none" />
            {err && <p role="alert" className="mt-2 text-sm text-rose-300">{err}</p>}
            <button type="button" onClick={send} disabled={busy} className="mt-4 h-13 min-h-12 w-full rounded-2xl bg-gold-primary text-[16px] font-black text-background active:scale-[0.98] disabled:opacity-50">{busy ? 'Enviando…' : 'Enviar calificación'}</button>
            <button type="button" onClick={close} className="mt-2 min-h-11 w-full text-[15px] font-semibold text-white/60">Ahora no</button>
          </>
        )}
        {!rate && <button type="button" onClick={close} className="mt-5 min-h-12 w-full rounded-2xl bg-gold-primary text-[16px] font-black text-background">Entendido</button>}
      </div>
    </div>
  );
}
