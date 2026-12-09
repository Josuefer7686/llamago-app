'use client';

import { useState } from 'react';
import { GoogleAuthProvider, signInWithPopup, signOut, type User } from 'firebase/auth';
import { ArrowRight, Bike, Check, MapPin, ShieldCheck, UserRound, MessageCircle } from 'lucide-react';
import { auth, isFirebaseConfigured } from '@/lib/firebase';

const PLAY_URL = 'https://play.google.com/apps/testing/bo.llamago.app';
type Step = 'home' | 'google' | 'role' | 'ready';

export default function AndroidPage() {
  const [step, setStep] = useState<Step>('home');
  const [user, setUser] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [trackingError, setTrackingError] = useState(false);

  async function login() {
    setBusy(true); setError('');
    try {
      if (!isFirebaseConfigured()) throw new Error('El acceso con Google no está disponible en este momento.');
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const credential = await signInWithPopup(auth, provider);
      setUser(credential.user); setStep('role');
    } catch { setError('No pudimos iniciar sesión con Google. Intenta nuevamente.'); }
    finally { setBusy(false); }
  }
  async function register(role: 'PASSENGER' | 'DRIVER') {
    if (!user) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/play-access', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` }, body: JSON.stringify({ action: 'register', role }) });
      if (!response.ok) throw new Error();
      setStep('ready');
    } catch { setError('No pudimos guardar tu registro. Revisa tu conexión e intenta otra vez.'); }
    finally { setBusy(false); }
  }
  async function openPlay() {
    if (!user || busy) return;
    setBusy(true); setTrackingError(false);
    try {
      const response = await fetch('/api/play-access', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` }, body: JSON.stringify({ action: 'click' }), keepalive: true });
      if (!response.ok) setTrackingError(true);
    } catch { setTrackingError(true); }
    finally { setBusy(false); window.location.assign(PLAY_URL); }
  }
  return (
    <main className="download-page h-[100dvh] overflow-y-auto bg-[#10120f] text-[#f9faf3]">
      <div className="mx-auto max-w-6xl px-6 sm:px-10">
        <header className="flex h-20 items-center justify-between border-b border-white/10">
          <img src="/wordmark.png" alt="LlamaGO" className="w-28" />
          <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.14em] text-white/55"><MapPin size={14} className="text-[#e9ed37]" /> Riberalta</span>
        </header>
        {step === 'home' ? <>
          <section className="grid min-h-[min(720px,calc(100dvh-80px))] items-center gap-12 py-14 md:grid-cols-2 md:py-20">
            <div className="hero-copy max-w-xl">
              <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#e9ed37]/25 bg-[#e9ed37]/10 px-4 py-2 text-xs font-bold text-[#e9ed37]"><span className="h-2 w-2 rounded-full bg-[#e9ed37]" /> YA EN GOOGLE PLAY · ACCESO ANTICIPADO</p>
              <h1 className="font-display text-5xl font-extrabold leading-[1.03] tracking-[-.04em] sm:text-7xl">Tu próximo viaje <span className="text-[#e9ed37]">empieza aquí.</span></h1>
              <p className="mt-6 max-w-md text-lg leading-relaxed text-white/65">Pide tu mototaxi en Riberalta o conecta como conductor. Regístrate y sé parte de los primeros en usar LlamaGO en Android.</p>
              <button onClick={() => setStep('google')} className="download-button mt-8 inline-flex min-h-14 w-full items-center justify-center gap-5 rounded-2xl bg-[#e9ed37] px-7 font-bold text-[#14160e] transition-transform active:scale-[.98] sm:w-auto">Registrarme ahora <ArrowRight size={20} /></button>
              <p className="mt-4 text-sm text-white/45">Solo necesitas tu cuenta de Google.</p>
            </div>
            <div className="phone-scene relative mx-auto w-full max-w-[430px] rounded-[36px] border border-white/10 bg-[#1b1e18] p-5 sm:p-7">
              <div className="rounded-[25px] bg-[#292e23] p-6 sm:p-8">
                <div className="flex items-center justify-between"><span className="text-sm font-bold text-white/60">TU CIUDAD, MÁS CERCA</span><MapPin className="text-[#e9ed37]" /></div>
                <p className="mt-10 font-display text-4xl font-extrabold leading-tight">Vamos<br /><span className="text-[#e9ed37]">contigo.</span></p>
                <div className="mt-10 flex items-center gap-4 rounded-2xl bg-[#f7f8ea] p-4 text-[#151710]"><span className="grid h-12 w-12 place-items-center rounded-xl bg-[#e9ed37]"><Bike /></span><span><strong className="block">LlamaGO</strong><span className="text-sm text-black/55">Mototaxis en Riberalta</span></span><ArrowRight className="ml-auto" size={19} /></div>
              </div>
              <p className="px-2 pt-5 text-sm leading-relaxed text-white/55">Una cuenta para comenzar. La aplicación te espera en Google Play.</p>
            </div>
          </section>
          <section className="grid gap-8 border-t border-white/10 py-14 sm:grid-cols-3">
            {[['01','Regístrate','Entra con tu cuenta de Google y elige cómo usarás LlamaGO.'],['02','Recibe acceso','Agregaremos tu correo a la prueba cerrada de Google Play.'],['03','Abre Google Play','Acepta la invitación y descarga la aplicación.']].map(([n,title,copy]) => <div key={n}><span className="text-sm font-bold text-[#e9ed37]">{n}</span><h2 className="mt-4 text-xl font-bold">{title}</h2><p className="mt-2 text-sm leading-relaxed text-white/55">{copy}</p></div>)}
          </section>
        </> : <section className="mx-auto flex min-h-[calc(100dvh-80px)] max-w-lg flex-col justify-center py-12">
          <button className="mb-8 self-start text-sm font-semibold text-white/55 hover:text-white" onClick={() => { setError(''); setStep(step === 'google' ? 'home' : step === 'role' ? 'google' : 'home'); }}>← Volver</button>
          {step === 'google' && <><p className="text-sm font-bold text-[#e9ed37]">PASO 1 DE 2</p><h1 className="mt-4 font-display text-4xl font-extrabold tracking-tight">Empecemos contigo.</h1><p className="mt-4 leading-relaxed text-white/60">Inicia sesión con Google. Usaremos tu correo para darte acceso a la prueba de LlamaGO en Google Play.</p><button disabled={busy} onClick={login} className="mt-8 flex min-h-14 w-full items-center justify-center gap-3 rounded-2xl bg-white px-5 font-bold text-[#202124] disabled:opacity-60"><span className="text-xl font-black text-[#4285f4]">G</span>{busy ? 'Conectando…' : 'Continuar con Google'}</button><p className="mt-5 text-sm text-white/45">Al continuar, aceptas la <a href="/privacidad" className="underline">política de privacidad</a>.</p></>}
          {step === 'role' && <><p className="text-sm font-bold text-[#e9ed37]">PASO 2 DE 2</p><h1 className="mt-4 font-display text-4xl font-extrabold tracking-tight">¿Cómo usarás LlamaGO?</h1><p className="mt-4 text-white/60">Elige una opción para tu cuenta {user?.email}.</p><div className="mt-8 space-y-3"><button disabled={busy} onClick={() => register('PASSENGER')} className="flex min-h-24 w-full items-center gap-4 rounded-2xl border border-white/15 bg-white/5 p-5 text-left hover:border-[#e9ed37]/60 disabled:opacity-60"><UserRound className="text-[#e9ed37]" /><span className="flex-1"><strong className="block">Soy pasajero</strong><span className="text-sm text-white/50">Quiero solicitar viajes.</span></span><ArrowRight size={19} /></button><button disabled={busy} onClick={() => register('DRIVER')} className="flex min-h-24 w-full items-center gap-4 rounded-2xl border border-white/15 bg-white/5 p-5 text-left hover:border-[#e9ed37]/60 disabled:opacity-60"><Bike className="text-[#e9ed37]" /><span className="flex-1"><strong className="block">Soy conductor</strong><span className="text-sm text-white/50">Quiero recibir solicitudes.</span></span><ArrowRight size={19} /></button></div><p className="mt-4 text-xs text-white/45">Si ya tienes una cuenta, conservaremos el rol que elegiste antes.</p><button onClick={async () => { await signOut(auth); setUser(null); setStep('google'); }} className="mt-4 self-start text-sm underline text-white/60">Usar otra cuenta</button></>}
          {step === 'ready' && <><div className="grid h-14 w-14 place-items-center rounded-full bg-[#e9ed37] text-[#151710]"><Check size={30} /></div><h1 className="mt-6 font-display text-4xl font-extrabold tracking-tight">¡Ya estás registrado!</h1><p className="mt-4 leading-relaxed text-white/65">Recibimos <strong className="text-white">{user?.email}</strong>. Vamos a agregarlo a la lista de acceso de Google Play.</p><div className="mt-7 rounded-2xl border border-white/10 bg-white/5 p-5"><div className="flex items-center gap-2 font-bold"><ShieldCheck size={20} className="text-[#e9ed37]" /> Acceso anticipado</div><p className="mt-3 text-sm leading-relaxed text-white/60">Por ahora estamos en una prueba cerrada de dos semanas. Primero debemos agregar tu correo; después podrás aceptar la invitación y descargar la app. Si todavía no aparece, vuelve a intentarlo más tarde o escríbenos.</p></div><button disabled={busy} onClick={openPlay} className="mt-6 flex min-h-14 w-full items-center justify-center gap-3 rounded-2xl bg-[#e9ed37] font-bold text-[#151710] disabled:opacity-60">Ir a Google Play <ArrowRight size={20} /></button>{trackingError && <p className="mt-2 text-xs text-white/50">No se pudo registrar la visita.</p>}<a href="https://wa.me/59176868110?text=Hola%2C%20necesito%20ayuda%20con%20el%20acceso%20a%20LlamaGO%20en%20Google%20Play" className="mt-5 flex min-h-12 items-center justify-center gap-2 text-sm font-semibold text-white/75"><MessageCircle size={18} /> ¿Necesitas ayuda? Escríbenos</a></>}
          {error && <p role="alert" className="mt-5 text-sm text-red-300">{error}</p>}
        </section>}
        <footer className="flex flex-wrap justify-between gap-4 border-t border-white/10 py-8 text-xs text-white/45"><span>© LlamaGO · Riberalta</span><a href="/privacidad" className="underline">Privacidad</a></footer>
      </div>
    </main>
  );
}
