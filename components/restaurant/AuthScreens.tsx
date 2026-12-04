'use client';

import { useState } from 'react';
import { ArrowLeft, BarChart3, Gift, Megaphone, Smartphone, Store } from 'lucide-react';
import { BigButton, ErrorNote, Field, inputCls, portalApi } from './ui';

const BENEFITS = [
  { icon: Gift, title: '100 % gratis', text: 'Registrarte y vender no cuesta nada. Sin comisión por tus ventas.' },
  { icon: Smartphone, title: 'Fácil desde el celular', text: 'Te guiamos paso a paso. Subes tus productos con fotos.' },
  { icon: BarChart3, title: 'Ves lo que ganas', text: 'Pedidos en vivo y un informe de cuánto vendiste con LlamaGO.' },
  { icon: Megaphone, title: 'Más clientes (opcional)', text: 'Si quieres, puedes aparecer primero con publicidad.' },
];

export function AuthScreens({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<'home' | 'register' | 'login'>('home');
  const [f, setF] = useState({ ownerName: '', phone: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    const res = await portalApi('/api/restaurant/auth', { action: mode, ...f });
    setBusy(false);
    if (!res.ok) return setErr(res.error || 'No se pudo continuar.');
    onDone();
  };

  if (mode === 'home') {
    return (
      <div className="space-y-8">
        <div className="pt-4 text-center">
          <div className="mx-auto mb-4 grid h-20 w-20 place-items-center rounded-3xl bg-gold-primary text-black"><Store className="h-10 w-10" aria-hidden /></div>
          <h1 className="font-display text-[34px] font-bold leading-tight text-white">Vende en <span className="text-gold-primary">LlamaGO</span></h1>
          <p className="mx-auto mt-3 max-w-sm text-[18px] text-text-secondary">Abre tu restaurante, tienda, farmacia o licorería en nuestra aplicación. <b className="text-white">Gratis.</b></p>
        </div>
        <ul className="space-y-3">
          {BENEFITS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-4 rounded-2xl border border-white/10 bg-surface-2 p-4">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-gold-primary/15 text-gold-primary"><Icon className="h-6 w-6" aria-hidden /></span>
              <span><span className="block text-[17px] font-bold text-white">{title}</span><span className="text-[15px] text-text-secondary">{text}</span></span>
            </li>
          ))}
        </ul>
        <div className="space-y-3">
          <BigButton onClick={() => setMode('register')}>Registrar mi negocio</BigButton>
          <BigButton tone="ghost" onClick={() => setMode('login')}>Ya tengo cuenta</BigButton>
        </div>
      </div>
    );
  }

  const register = mode === 'register';
  return (
    <form onSubmit={submit} className="space-y-6">
      <button type="button" onClick={() => { setMode('home'); setErr(''); }} className="flex h-11 items-center gap-1 text-[15px] font-semibold text-gold-light"><ArrowLeft className="h-5 w-5" /> Atrás</button>
      <div>
        <h1 className="font-display text-3xl font-bold text-white">{register ? 'Crea tu cuenta' : 'Entra a tu negocio'}</h1>
        <p className="mt-2 text-[16px] text-text-secondary">{register ? 'Con tu celular y una contraseña. Es lo único que necesitas para empezar.' : 'Con tu celular y tu contraseña.'}</p>
      </div>
      {register && <Field label="Tu nombre"><input className={inputCls} value={f.ownerName} onChange={(e) => set('ownerName', e.target.value)} autoComplete="name" maxLength={60} placeholder="Ej: María Pérez" /></Field>}
      <Field label="Tu celular" hint={register ? 'Será tu usuario para entrar.' : undefined}>
        <input className={inputCls} value={f.phone} onChange={(e) => set('phone', e.target.value)} inputMode="tel" autoComplete="tel" placeholder="7XXXXXXX" />
      </Field>
      <Field label="Contraseña" hint={register ? 'Mínimo 6 caracteres. Anótala para no olvidarla.' : undefined}>
        <input className={inputCls} type="password" value={f.password} onChange={(e) => set('password', e.target.value)} autoComplete={register ? 'new-password' : 'current-password'} />
      </Field>
      <ErrorNote text={err} />
      <BigButton type="submit" busy={busy}>{register ? 'Crear cuenta y continuar' : 'Entrar'}</BigButton>
      <p className="text-center text-[15px] text-text-secondary">
        {register ? '¿Ya tienes cuenta? ' : '¿Primera vez? '}
        <button type="button" className="font-bold text-gold-light" onClick={() => { setMode(register ? 'login' : 'register'); setErr(''); }}>{register ? 'Entrar' : 'Registrar mi negocio'}</button>
      </p>
      {!register && <p className="text-center text-sm text-text-secondary">¿Olvidaste tu contraseña? Escríbenos por WhatsApp y te ayudamos a recuperarla.</p>}
    </form>
  );
}
