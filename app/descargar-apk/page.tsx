'use client';

import { useState } from 'react';
import { GoogleAuthProvider, signInWithPopup, signOut, type User } from 'firebase/auth';
import { ArrowRight, ArrowUpRight, Bike, Check, MapPin, ShieldCheck, UserRound, MessageCircle, ChevronLeft } from 'lucide-react';
import './landing.css';
import { auth, isFirebaseConfigured } from '@/lib/firebase';

const PLAY_URL = 'https://play.google.com/apps/testing/bo.llamago.app';
const ADMIN_WA = '59176868110';
type Step = 'home' | 'google' | 'role' | 'ready';
type RoleChoice = 'PASSENGER' | 'DRIVER';

export default function AndroidPage() {
  const [step, setStep] = useState<Step>('home');
  const [user, setUser] = useState<User | null>(null);
  const [selectedRole, setSelectedRole] = useState<RoleChoice>('PASSENGER');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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
  function buildWhatsAppUrl(role: RoleChoice, email: string | null | undefined) {
    const roleLabel = role === 'DRIVER' ? 'Conductor' : 'Pasajero';
    const mail = email || 'sin correo';
    const text = `Hola, quiero registrarme y descargar LlamaGO desde Play Store como ${roleLabel}. Mi correo de Google es: ${mail}`;
    return `https://wa.me/${ADMIN_WA}?text=${encodeURIComponent(text)}`;
  }

  function register(role: RoleChoice) {
    if (!user) return;
    setError('');
    setSelectedRole(role);
    setStep('ready');
    window.open(buildWhatsAppUrl(role, user.email), '_blank', 'noopener,noreferrer');
  }

  function openPlay() {
    window.location.assign(PLAY_URL);
  }
  return (
    <main className="landing">
      <header className="landing-header landing-wrap">
        <a href="/descargar-apk" aria-label="LlamaGO, inicio" className="landing-brand"><img src="/wordmark.png" alt="LlamaGO" /></a>
        <div className="landing-header-right"><span><MapPin size={14} /> Riberalta, Bolivia</span><button onClick={() => setStep('google')}>Registrarme <ArrowUpRight size={16} /></button></div>
      </header>
      {step === 'home' ? <>
        <section className="landing-hero landing-wrap">
          <div className="landing-hero-copy">
            <div className="landing-availability"><span /> Disponible en Android <i /> Acceso anticipado</div>
            <h1>Tu ciudad.<br />Tu ritmo.<br /><em>Tu LlamaGO.</em></h1>
            <p>El viaje que necesitas, más cerca de ti. Muévete por Riberalta y descubre todo lo que puedes hacer desde una sola app.</p>
            <button className="landing-primary" onClick={() => setStep('google')}><span>Empezar ahora</span><span className="landing-button-arrow"><ArrowRight size={20} /></span></button>
            <div className="landing-register-note"><img className="landing-google-g" src="/play-preview/google.png" alt="" /><span>Regístrate con tu cuenta de Google<br /><strong>y únete al acceso anticipado.</strong></span></div>
          </div>
          <div className="landing-showcase" aria-label="Vista previa de la aplicación LlamaGO">
            <div className="landing-orbit orbit-one" /><div className="landing-orbit orbit-two" />
            <div className="landing-back-word" aria-hidden="true">GO</div>
            <div className="landing-phone"><div className="landing-phone-speaker" /><img src="/play-preview/inicio.png" alt="Pantalla de inicio real de la aplicación LlamaGO" /></div>
            <div className="landing-floating landing-floating-top"><span className="landing-float-icon"><MapPin size={19} /></span><span><small>Tu ciudad, conectada</small><strong>Riberalta</strong></span></div>
            <div className="landing-floating landing-floating-bottom"><span className="landing-float-icon yellow"><Bike size={21} /></span><span><small>Tu próximo viaje</small><strong>En un toque</strong></span><ArrowUpRight size={16} /></div>
            <div className="landing-showcase-caption">LA APP DE TU CIUDAD <span>↗</span></div>
          </div>
        </section>
        <section className="landing-marquee" aria-label="Servicios de LlamaGO"><div><span>MOTOTAXI</span><b>✳</b><span>DELIVERY</span><b>✳</b><span>RIBERALTA</span><b>✳</b><span>MOTOTAXI</span><b>✳</b><span>DELIVERY</span><b>✳</b><span>RIBERALTA</span><b>✳</b></div></section>
        <section className="landing-how landing-wrap" id="como-funciona"><div className="landing-how-heading"><div><span className="landing-label">ASÍ DE FÁCIL</span><h2>Tu lugar en<br /><em>LlamaGO.</em></h2></div><p>Estamos abriendo las puertas a nuestros primeros usuarios en Google Play. Así puedes unirte:</p></div>
          <div className="landing-steps"><article><span>01</span><h3>Entra con Google</h3><p>Regístrate con tu cuenta y elige si quieres viajar o conducir.</p></article><article><span>02</span><h3>Recibe acceso</h3><p>Agregaremos tu correo a la lista de la prueba cerrada.</p></article><article><span>03</span><h3>Nos vemos en la app</h3><p>Acepta la invitación en Google Play y descarga LlamaGO.</p></article></div>
          <div className="landing-access"><ShieldCheck size={23} /><p><strong>Estamos en acceso anticipado.</strong> Durante esta prueba, primero necesitamos agregar tu correo para que Google Play te dé acceso. Si aún no aparece, escríbenos.</p><a href="https://wa.me/59176868110?text=Hola%2C%20necesito%20ayuda%20con%20LlamaGO">Pedir ayuda <ArrowUpRight size={16} /></a></div>
        </section>
        <section className="landing-close"><div className="landing-wrap"><p>RIBERALTA SE MUEVE CONTIGO</p><h2>¿Listo para<br /><em>empezar?</em></h2><button className="landing-primary landing-dark-button" onClick={() => setStep('google')}><span>Crear mi cuenta</span><span className="landing-button-arrow"><ArrowRight size={20} /></span></button></div></section>
      </> : <section className="landing-flow landing-wrap" key={step}>
        <div className="landing-flow-card"><button className="landing-back" onClick={() => { setError(''); setStep(step === 'google' ? 'home' : step === 'role' ? 'google' : 'home'); }}><ChevronLeft size={18} /> Volver</button>
          {step === 'google' && <><div className="landing-flow-icon"><UserRound size={25} /></div><p className="landing-flow-progress">TU CUENTA · 01 / 02</p><h1>Todo empieza<br /><em>contigo.</em></h1><p className="landing-flow-copy">Inicia sesión con Google. Usaremos tu correo para darte acceso a la prueba de LlamaGO en Google Play.</p><button disabled={busy} onClick={login} className="landing-google-button"><img className="landing-google-g" src="/play-preview/google.png" alt="" />{busy ? 'Conectando…' : 'Continuar con Google'}<ArrowRight size={18} /></button><p className="landing-flow-footnote">Al continuar, aceptas la <a href="/privacidad">política de privacidad</a>.</p></>}
          {step === 'role' && <><div className="landing-flow-icon"><Bike size={25} /></div><p className="landing-flow-progress">TU CUENTA · 02 / 02</p><h1>¿Cómo usarás<br /><em>LlamaGO?</em></h1><p className="landing-flow-copy">Elige una opción para <strong>{user?.email}</strong>.</p><div className="landing-role-list"><button disabled={busy} onClick={() => register('PASSENGER')}><span><UserRound size={22} /></span><div><strong>Soy pasajero</strong><small>Quiero solicitar viajes.</small></div><ArrowRight size={20} /></button><button disabled={busy} onClick={() => register('DRIVER')}><span><Bike size={22} /></span><div><strong>Soy conductor</strong><small>Quiero recibir solicitudes.</small></div><ArrowRight size={20} /></button></div><p className="landing-flow-footnote">Al elegir, se abrirá WhatsApp con tu correo listo para pedir acceso en Play Store. Tu cuenta se creará dentro de la app.</p><button onClick={async () => { await signOut(auth); setUser(null); setStep('google'); }} className="landing-other-account">Usar otra cuenta</button></>}
          {step === 'ready' && <><div className="landing-flow-icon"><Check size={27} /></div><p className="landing-flow-progress">SOLICITUD LISTA</p><h1>Un paso<br /><em>más.</em></h1><p className="landing-flow-copy">Envía el mensaje por WhatsApp con tu correo <strong>{user?.email}</strong> para habilitarte el acceso en Google Play.</p><div className="landing-flow-notice"><ShieldCheck size={22} /><div><strong>Acceso anticipado</strong><p>Apenas aprobemos tu correo en Google Play Console te avisamos por WhatsApp para que entres con el botón de abajo y descargues la app.</p></div></div><a href={buildWhatsAppUrl(selectedRole, user?.email)} target="_blank" rel="noopener noreferrer" className="landing-primary landing-flow-primary" style={{ textDecoration: 'none', marginBottom: 12 }}><span>Enviar solicitud por WhatsApp</span><span className="landing-button-arrow"><MessageCircle size={20} /></span></a><button onClick={openPlay} className="landing-google-button" style={{ width: '100%', justifyContent: 'center' }}><span>Ya me aprobaron · Ir a Google Play</span><ArrowRight size={18} /></button></>}
          {error && <p role="alert" className="landing-error">{error}</p>}
        </div><div className="landing-flow-aside" aria-hidden="true"><span>LLAMAGO</span><strong>Nos vemos<br /><em>en el camino.</em></strong><div className="landing-aside-line" /><p>Tu ciudad se mueve contigo.</p></div>
      </section>}
      <footer className="landing-footer landing-wrap"><img src="/wordmark.png" alt="LlamaGO" /><span>Hecho para mover Riberalta.</span><a href="/privacidad">Privacidad <ArrowUpRight size={14} /></a><span>© LlamaGO</span></footer>
    </main>
  );
}
