'use client';

import { useState } from 'react';
import { Check, Megaphone, Sparkles, Star } from 'lucide-react';
import { AD_PLANS, activePlan, type AdPlan } from '@/lib/delivery';
import { BigButton, ErrorNote, fmtBs, portalApi, type PortalRestaurant } from './ui';

const WEEKS = [1, 2, 4];

export function AdsTab({ restaurant: r }: { restaurant: PortalRestaurant }) {
  const current = activePlan(r);
  const [plan, setPlan] = useState<AdPlan>('DESTACADO');
  const [weeks, setWeeks] = useState(1);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);

  const send = async () => {
    setBusy(true); setErr('');
    const res = await portalApi('/api/restaurant/me', { action: 'adRequest', plan, weeks });
    setBusy(false);
    if (!res.ok) return setErr(res.error || 'No se pudo enviar.');
    setSent(true);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-white">Publicidad</h2>
        <p className="mt-1 text-[16px] text-text-secondary">Aparecer en LlamaGO es <b className="text-white">gratis y siempre lo será</b>. La publicidad es opcional: sirve para que más clientes te vean primero.</p>
      </div>

      {current && (
        <div className="rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-[15px] text-emerald-200">
          <p className="flex items-center gap-2 font-bold"><Check className="h-5 w-5" /> Tienes el plan {AD_PLANS[current].label}</p>
          <p className="mt-1">Vigente hasta el {new Date(r.planUntilMs || 0).toLocaleDateString('es-BO', { day: 'numeric', month: 'long' })}.</p>
        </div>
      )}

      <section className="rounded-2xl bg-surface-2 p-4">
        <h3 className="mb-3 text-[17px] font-bold text-white">¿Cómo funciona?</h3>
        <ol className="space-y-3 text-[15px] text-white/90">
          <li className="flex gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gold-primary font-bold text-black">1</span> Eliges un plan y cuántas semanas.</li>
          <li className="flex gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gold-primary font-bold text-black">2</span> Te escribimos por WhatsApp para coordinar el pago (QR o transferencia).</li>
          <li className="flex gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gold-primary font-bold text-black">3</span> Activamos tu anuncio y en “Ganancias” ves cuánta gente te vio y cuántos pedidos trajo.</li>
        </ol>
        <p className="mt-3 text-sm text-text-secondary">Los anuncios siempre dicen “Patrocinado”. No hay pop-ups ni videos.</p>
      </section>

      <div className="space-y-3" role="radiogroup" aria-label="Plan de publicidad">
        {(Object.keys(AD_PLANS) as AdPlan[]).map((p) => (
          <button key={p} type="button" role="radio" aria-checked={plan === p} onClick={() => setPlan(p)}
            className={`w-full rounded-2xl border-2 p-4 text-left ${plan === p ? 'border-gold-primary bg-gold-primary/10' : 'border-white/10 bg-surface-2'}`}>
            <span className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-[18px] font-bold text-white">{p === 'PREMIUM' ? <Sparkles className="h-5 w-5 text-gold-primary" /> : <Star className="h-5 w-5 text-gold-primary" />} {AD_PLANS[p].label}</span>
              <span className="font-display text-xl font-bold text-gold-light">{fmtBs(AD_PLANS[p].weekly)}<span className="text-sm font-normal text-text-secondary"> /semana</span></span>
            </span>
            <span className="mt-2 block text-[15px] text-white/85">{AD_PLANS[p].perks}</span>
          </button>
        ))}
      </div>

      <div>
        <span className="mb-2 block text-[15px] font-semibold text-white">¿Cuántas semanas?</span>
        <div className="flex gap-2">
          {WEEKS.map((w) => (
            <button key={w} type="button" onClick={() => setWeeks(w)}
              className={`h-12 flex-1 rounded-xl text-[16px] font-bold ${weeks === w ? 'bg-gold-primary text-black' : 'bg-surface-2 text-white/85'}`}>{w} {w === 1 ? 'semana' : 'semanas'}</button>
          ))}
        </div>
        <p className="mt-3 text-[17px] text-white">Total: <b className="text-gold-light">{fmtBs(AD_PLANS[plan].weekly * weeks)}</b></p>
      </div>

      {sent ? (
        <div className="rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-[15px] text-emerald-200">
          <p className="flex items-center gap-2 font-bold"><Check className="h-5 w-5" /> ¡Recibimos tu solicitud!</p>
          <p className="mt-1">Te escribiremos por WhatsApp al +591 {r.phone} para coordinar el pago y activar tu plan.</p>
        </div>
      ) : (
        <>
          <ErrorNote text={err} />
          <BigButton onClick={send} busy={busy} disabled={r.status !== undefined && r.status !== 'APPROVED'}><Megaphone className="h-5 w-5" /> Quiero este plan</BigButton>
          <p className="text-center text-sm text-text-secondary">Enviar la solicitud no te cobra nada: primero hablamos contigo.</p>
        </>
      )}
    </div>
  );
}
