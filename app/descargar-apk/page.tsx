'use client';

import { useState, type CSSProperties } from 'react';
import { GoogleAuthProvider, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  ArrowRight,
  ArrowUpRight,
  Bike,
  Check,
  ChevronLeft,
  Headphones,
  MessageCircle,
  Plus,
  ShieldCheck,
  Sparkles,
  UserRound,
} from 'lucide-react';
import './landing.css';
import { auth, isFirebaseConfigured } from '@/lib/firebase';

const PLAY_URL = 'https://play.google.com/apps/testing/bo.llamago.app';
const SUPPORT_WA = '59173996252';
const SUPPORT_WA_URL = `https://wa.me/${SUPPORT_WA}?text=${encodeURIComponent(
  'Hola LlamaGO, necesito ayuda con la app / descarga desde Play Store.'
)}`;

type Step = 'home' | 'google' | 'role' | 'ready';
type RoleChoice = 'PASSENGER' | 'DRIVER';

const SNOWFLAKES: Array<{
  left: string;
  size: number;
  dur: string;
  delay: string;
  drift: string;
  op: number;
  gold?: boolean;
}> = [
  { left: '4%', size: 5, dur: '11s', delay: '0s', drift: '28px', op: 0.65 },
  { left: '9%', size: 3, dur: '14s', delay: '-3s', drift: '-22px', op: 0.45 },
  { left: '14%', size: 6, dur: '12.5s', delay: '-6s', drift: '32px', op: 0.72 },
  { left: '19%', size: 4, dur: '16s', delay: '-1s', drift: '-18px', op: 0.5, gold: true },
  { left: '25%', size: 5, dur: '10.5s', delay: '-8s', drift: '24px', op: 0.62 },
  { left: '31%', size: 3, dur: '15s', delay: '-4s', drift: '-26px', op: 0.48 },
  { left: '37%', size: 7, dur: '13s', delay: '-9s', drift: '20px', op: 0.58 },
  { left: '43%', size: 4, dur: '11.5s', delay: '-2s', drift: '-30px', op: 0.65 },
  { left: '49%', size: 5, dur: '14.5s', delay: '-5s', drift: '22px', op: 0.55, gold: true },
  { left: '55%', size: 3, dur: '12s', delay: '-10s', drift: '-16px', op: 0.5 },
  { left: '61%', size: 6, dur: '13.5s', delay: '-3.5s', drift: '30px', op: 0.68 },
  { left: '67%', size: 4, dur: '15.5s', delay: '-7s', drift: '-24px', op: 0.46 },
  { left: '73%', size: 5, dur: '11s', delay: '-1.5s', drift: '26px', op: 0.64 },
  { left: '79%', size: 3, dur: '14s', delay: '-11s', drift: '-20px', op: 0.5, gold: true },
  { left: '84%', size: 6, dur: '12.5s', delay: '-4.5s', drift: '18px', op: 0.7 },
  { left: '90%', size: 4, dur: '16.5s', delay: '-6.5s', drift: '-28px', op: 0.54 },
  { left: '95%', size: 5, dur: '10.8s', delay: '-2.5s', drift: '22px', op: 0.6 },
  { left: '12%', size: 4, dur: '17s', delay: '-12s', drift: '16px', op: 0.4 },
  { left: '34%', size: 5, dur: '13.2s', delay: '-7.2s', drift: '-19px', op: 0.52 },
  { left: '58%', size: 4, dur: '15.8s', delay: '-9.4s', drift: '25px', op: 0.45 },
  { left: '76%', size: 6, dur: '12.2s', delay: '-5.6s', drift: '-22px', op: 0.62 },
  { left: '88%', size: 3, dur: '14.2s', delay: '-8.2s', drift: '20px', op: 0.44 },
];

const BULB_COLORS = ['c-gold', 'c-red', 'c-green', 'c-ice'];

const FAQS: Array<{ q: string; a: string }> = [
  {
    q: '¿Por qué me piden mi correo de Gmail para descargar en Android?',
    a: 'No te pedimos contraseñas ni datos bancarios. Solo necesitamos tu correo de Gmail para agregarte a la lista de acceso anticipado de Google Play y que te deje descargar la app oficial de forma segura.',
  },
  {
    q: '¿Qué pasa si tengo un iPhone?',
    a: 'Puedes usar LlamaGO desde el navegador de tu iPhone entrando a llamago-bo.web.app. No necesitas descargar nada de ninguna tienda: inicia sesión y pide tu viaje, delivery o mandado.',
  },
  {
    q: '¿Qué servicios incluye LlamaGO?',
    a: 'Mototaxi, taxi en auto, motocar, delivery de comida y tiendas con pago por QR, y mandados punto a punto (compras, paquetes y encargos rápidos) con seguimiento GPS en vivo.',
  },
  {
    q: '¿Cómo puedo trabajar como conductor o registrar mi negocio?',
    a: 'Si quieres conducir, descarga la app y elige la opción “Soy conductor” para subir tus documentos. Si tienes un restaurante o tienda, regístralo directo en llamago-bo.web.app/restaurante.',
  },
  {
    q: '¿Dónde recibo soporte técnico si algo no me funciona?',
    a: 'Escríbenos directo a nuestro WhatsApp oficial (+591 73996252) tocando el botón de Soporte Técnico. Nuestro asistente responde al instante y, si hace falta, te deriva con una persona real.',
  },
];

function SantaHatSvg() {
  return (
    <svg className="snow-btn-hat" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path
        d="M14 40C16 20 30 10 47 16C42 22 41 29 44 40H14Z"
        fill="#dc3232"
        stroke="#a81d1d"
        strokeWidth="1.5"
      />
      <path
        d="M44 15C50 18 55 26 53 33"
        stroke="#dc3232"
        strokeWidth="8"
        strokeLinecap="round"
      />
      <circle cx="53" cy="34" r="6.5" fill="#f7fbff" />
      <rect x="10" y="37" width="38" height="11" rx="5.5" fill="#f7fbff" />
      <path d="M16 40H42" stroke="#dce8f5" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function SnowCapSvg() {
  return (
    <svg
      className="snow-btn-cap"
      viewBox="0 0 260 28"
      preserveAspectRatio="none"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M2 16C12 4 28 12 42 7C58 2 76 13 94 8C114 2 132 14 152 8C170 2 188 12 208 7C226 3 246 8 258 16C252 21 240 16 228 20C214 25 198 15 182 19C164 23 148 16 130 20C112 24 92 15 74 19C56 23 38 15 22 19C12 21 5 19 2 16Z"
        fill="url(#snowCapGrad)"
      />
      <defs>
        <linearGradient id="snowCapGrad" x1="130" y1="0" x2="130" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="75%" stopColor="#e6f1fb" />
          <stop offset="100%" stopColor="#cfe2f5" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function FestiveDownloadButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <div className="snow-btn-wrap">
      <SantaHatSvg />
      <div className="snow-btn-flakes" aria-hidden="true">
        <span className="snow-btn-flake" style={{ left: '18%', animationDelay: '0s' }} />
        <span className="snow-btn-flake" style={{ left: '42%', animationDelay: '0.9s' }} />
        <span className="snow-btn-flake" style={{ left: '66%', animationDelay: '1.6s' }} />
        <span className="snow-btn-flake" style={{ left: '84%', animationDelay: '0.4s' }} />
      </div>
      <SnowCapSvg />
      <button type="button" className="landing-primary" onClick={onClick}>
        <span>{label}</span>
        <span className="landing-button-arrow">
          <ArrowRight size={20} />
        </span>
      </button>
    </div>
  );
}

export default function AndroidPage() {
  const [step, setStep] = useState<Step>('home');
  const [user, setUser] = useState<User | null>(null);
  const [selectedRole, setSelectedRole] = useState<RoleChoice>('PASSENGER');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  async function login() {
    setBusy(true);
    setError('');
    try {
      if (!isFirebaseConfigured()) {
        throw new Error('El acceso con Google no está disponible en este momento.');
      }
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const credential = await signInWithPopup(auth, provider);
      setUser(credential.user);
      setStep('role');
    } catch {
      setError('No pudimos iniciar sesión con Google. Intenta nuevamente.');
    } finally {
      setBusy(false);
    }
  }

  function buildWhatsAppUrl(role: RoleChoice, email: string | null | undefined) {
    const roleLabel = role === 'DRIVER' ? 'Conductor' : 'Pasajero';
    const mail = email || 'sin correo';
    const text = `Hola, quiero registrarme y descargar LlamaGO desde Play Store como ${roleLabel}. Mi correo de Google es: ${mail}`;
    return `https://wa.me/${SUPPORT_WA}?text=${encodeURIComponent(text)}`;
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
      {/* Nieve suave GPU-only en toda la pantalla */}
      <div className="snow-layer" aria-hidden="true">
        {SNOWFLAKES.map((f, idx) => (
          <span
            key={idx}
            className={f.gold ? 'snowflake is-gold' : 'snowflake'}
            style={
              {
                left: f.left,
                width: f.size,
                height: f.size,
                animationDuration: f.dur,
                animationDelay: f.delay,
                '--sf-drift': f.drift,
                '--sf-op': f.op,
              } as CSSProperties
            }
          />
        ))}
      </div>

      {/* Guirnalda sutil de luces */}
      <div className="xmas-lights" aria-hidden="true">
        {Array.from({ length: 18 }).map((_, i) => (
          <span
            key={i}
            className={`xmas-bulb ${BULB_COLORS[i % BULB_COLORS.length]}`}
            style={{ animationDelay: `${(i % 5) * 0.45}s` }}
          />
        ))}
      </div>

      {/* Header flotante translúcido estilo Apple */}
      <div className="landing-header-outer">
        <header className="landing-header">
          <a
            href="/descargar-apk"
            onClick={(e) => {
              e.preventDefault();
              setStep('home');
            }}
            aria-label="LlamaGO, inicio"
            className="landing-brand"
          >
            <span className="landing-brand-badge">
              <img src="/logo-wide-dark-navidad.png" alt="LlamaGO" />
            </span>
          </a>

          {step === 'home' && (
            <nav className="landing-nav" aria-label="Navegación principal">
              <a href="#servicios">Servicios</a>
              <a href="#como-funciona">Cómo funciona</a>
              <a href="#faq">Preguntas</a>
            </nav>
          )}

          <div className="landing-header-right">
            <a
              href={SUPPORT_WA_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="landing-pill-ghost"
              aria-label="Soporte técnico por WhatsApp"
            >
              <Headphones size={15} />
              <span>Soporte</span>
            </a>
            <button type="button" className="landing-pill-cta" onClick={() => setStep('google')}>
              Descargar <ArrowUpRight size={15} />
            </button>
          </div>
        </header>
      </div>

      {step === 'home' ? (
        <>
          {/* Hero */}
          <section className="landing-hero landing-wrap">
            <div className="landing-hero-copy">
              <div className="landing-availability">
                <span className="landing-dot-live" />
                Edición Navidad · Bolivia
              </div>

              <h1>
                Tu ciudad.
                <br />
                Tu ritmo.
                <br />
                <em>Tu LlamaGO.</em>
              </h1>

              <p>
                Mototaxi, taxi en auto, delivery y mandados desde una sola app rápida y segura.
                Descárgala desde Google Play y muévete esta Navidad sin complicaciones.
              </p>

              <div className="landing-hero-actions">
                <FestiveDownloadButton
                  label="Descargar en Google Play"
                  onClick={() => setStep('google')}
                />
                <a
                  href={SUPPORT_WA_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="landing-secondary-btn"
                >
                  <MessageCircle size={19} />
                  Soporte técnico
                </a>
              </div>

              <div className="landing-register-note">
                <img className="landing-google-g" src="/play-preview/google.png" alt="" />
                <span>
                  Acceso anticipado con tu cuenta de Google.{' '}
                  <strong>Sin contraseñas ni datos bancarios.</strong>
                </span>
              </div>
            </div>

            <div className="landing-showcase" aria-label="Vista previa de la aplicación LlamaGO">
              <div className="landing-glow-gold" aria-hidden="true" />
              <div className="landing-glow-frost" aria-hidden="true" />
              <div className="landing-orbit" aria-hidden="true" />
              <div className="landing-orbit orbit-two" aria-hidden="true" />

              <div className="landing-phone">
                <div className="landing-phone-island" aria-hidden="true" />
                <img
                  src="/play-preview/inicio.png"
                  alt="Pantalla de inicio real de la aplicación LlamaGO"
                />
              </div>

              <div className="landing-floating landing-floating-top">
                <img src="/christmas/icon-taxi-navidad.png" alt="" />
                <span>
                  <small>Mototaxi y auto</small>
                  <strong>Tarifas claras</strong>
                </span>
              </div>

              <div className="landing-floating landing-floating-mid">
                <img src="/christmas/icon-delivery-navidad.png" alt="" />
                <span>
                  <small>Comida y tiendas</small>
                  <strong>Delivery por QR</strong>
                </span>
              </div>

              <div className="landing-floating landing-floating-bottom">
                <img src="/christmas/icon-mandados-navidad.png" alt="" />
                <span>
                  <small>Compras y encargos</small>
                  <strong>Mandados en vivo</strong>
                </span>
              </div>
            </div>
          </section>

          {/* Marquee festivo */}
          <section className="landing-marquee" aria-label="Servicios de LlamaGO">
            <div>
              <span>MOTOTAXI</span>
              <b>✦</b>
              <span>TAXI AUTO</span>
              <b>✦</b>
              <span>DELIVERY QR</span>
              <b>✦</b>
              <span>MANDADOS</span>
              <b>✦</b>
              <span>BOLIVIA</span>
              <b>✦</b>
              <span>FELICES FIESTAS</span>
              <b>✦</b>
              <span>MOTOTAXI</span>
              <b>✦</b>
              <span>TAXI AUTO</span>
              <b>✦</b>
              <span>DELIVERY QR</span>
              <b>✦</b>
              <span>MANDADOS</span>
              <b>✦</b>
              <span>BOLIVIA</span>
              <b>✦</b>
              <span>FELICES FIESTAS</span>
              <b>✦</b>
            </div>
          </section>

          {/* Servicios */}
          <section className="landing-section landing-wrap" id="servicios">
            <div className="landing-section-head">
              <div>
                <span className="landing-label">
                  <Sparkles size={13} /> TODO EN UNA APP
                </span>
                <h2>
                  Pide, viaja y
                  <br />
                  <em>disfruta.</em>
                </h2>
              </div>
              <p>
                Diseñada para ser simple, rápida y segura desde el primer toque. Sin pasos
                enredados ni sorpresas en el precio.
              </p>
            </div>

            <div className="landing-services-grid">
              <article className="service-card">
                <img src="/christmas/icon-taxi-navidad.png" alt="Taxi y mototaxi" />
                <h3>Mototaxi y Taxi Auto</h3>
                <p>
                  Pide en segundos con tarifa calculada por distancia y sigue a tu conductor por
                  GPS en tiempo real.
                </p>
              </article>
              <article className="service-card">
                <img src="/christmas/icon-delivery-navidad.png" alt="Delivery de comida y tiendas" />
                <h3>Delivery 100% prepago</h3>
                <p>
                  Comida y tiendas locales a tu puerta. Pagas por QR y el repartidor te lleva tu
                  pedido sin cobros extra.
                </p>
              </article>
              <article className="service-card">
                <img src="/christmas/icon-mandados-navidad.png" alt="Mandados rápidos" />
                <h3>Mandados al instante</h3>
                <p>
                  ¿Olvidaste las llaves o necesitas algo de la farmacia? Marca los dos puntos en el
                  mapa y nosotros lo llevamos.
                </p>
              </article>
            </div>
          </section>

          {/* Cómo descargar */}
          <section className="landing-section landing-wrap" id="como-funciona">
            <div className="landing-section-head">
              <div>
                <span className="landing-label">ASÍ DE FÁCIL</span>
                <h2>
                  Tu acceso en
                  <br />
                  <em>3 pasos.</em>
                </h2>
              </div>
              <p>
                Mientras completamos la publicación abierta en Google Play, habilitamos tu correo
                en minutos por WhatsApp.
              </p>
            </div>

            <div className="landing-steps">
              <article className="step-card">
                <span className="step-num">01</span>
                <h3>Entra con Google</h3>
                <p>Toca “Descargar en Google Play” y elige tu Gmail de pasajero o conductor.</p>
              </article>
              <article className="step-card">
                <span className="step-num">02</span>
                <h3>Envía el mensaje</h3>
                <p>Se abrirá nuestro WhatsApp oficial (+591 73996252) con tu correo ya listo.</p>
              </article>
              <article className="step-card">
                <span className="step-num">03</span>
                <h3>Descarga la app</h3>
                <p>Te habilitamos en la prueba cerrada y bajas LlamaGO directo desde Play Store.</p>
              </article>
            </div>

            <div className="support-card">
              <div className="support-card-left">
                <div className="support-icon">
                  <ShieldCheck size={24} />
                </div>
                <div>
                  <h3>Soporte técnico directo por WhatsApp</h3>
                  <p>
                    ¿No te aparece el botón de instalar o tienes dudas? Escríbenos al{' '}
                    <strong>+591 73996252</strong>. Nuestro bot oficial te responde al instante y
                    si necesitas ayuda humana, te atendemos.
                  </p>
                </div>
              </div>
              <a
                href={SUPPORT_WA_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="support-cta"
              >
                <MessageCircle size={19} />
                Abrir soporte
              </a>
            </div>
          </section>

          {/* Preguntas frecuentes */}
          <section className="landing-section landing-wrap" id="faq">
            <div className="landing-section-head">
              <div>
                <span className="landing-label">PREGUNTAS FRECUENTES</span>
                <h2>
                  ¿Dudas?
                  <br />
                  <em>Te respondemos.</em>
                </h2>
              </div>
              <p>Todo lo que necesitas saber antes de descargar LlamaGO en tu teléfono.</p>
            </div>

            <div className="faq-list">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className={`faq-item${isOpen ? ' open' : ''}`}>
                    <button
                      type="button"
                      className="faq-trigger"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                    >
                      <span>{item.q}</span>
                      <span className="faq-plus" aria-hidden="true">
                        <Plus size={16} />
                      </span>
                    </button>
                    <div className="faq-panel">
                      <div className="faq-panel-inner">
                        <p>{item.a}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Cierre */}
          <section className="landing-close">
            <div className="landing-wrap">
              <span className="landing-label">BOLIVIA SE MUEVE CONTIGO</span>
              <h2>
                ¿Listo para
                <br />
                <em>empezar?</em>
              </h2>
              <p>
                Únete a LlamaGO y vive una forma más rápida, clara y segura de moverte y pedir lo
                que necesites.
              </p>
              <div className="landing-close-actions">
                <FestiveDownloadButton
                  label="Obtener acceso ahora"
                  onClick={() => setStep('google')}
                />
                <a
                  href={SUPPORT_WA_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="landing-secondary-btn"
                >
                  <Headphones size={18} />
                  Hablar con soporte
                </a>
              </div>
            </div>
          </section>
        </>
      ) : (
        <section className="landing-flow landing-wrap" key={step}>
          <div className="landing-flow-card">
            <button
              type="button"
              className="landing-back"
              onClick={() => {
                setError('');
                setStep(step === 'google' ? 'home' : step === 'role' ? 'google' : 'home');
              }}
            >
              <ChevronLeft size={18} /> Volver
            </button>

            {step === 'google' && (
              <>
                <div className="landing-flow-icon">
                  <UserRound size={25} />
                </div>
                <p className="landing-flow-progress">TU CUENTA · 01 / 02</p>
                <h1>
                  Todo empieza
                  <br />
                  <em>contigo.</em>
                </h1>
                <p className="landing-flow-copy">
                  Inicia sesión con Google. Usaremos solo tu correo de Gmail para darte acceso a la
                  descarga oficial de LlamaGO en Google Play.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={login}
                  className="landing-google-button"
                >
                  <img className="landing-google-g" src="/play-preview/google.png" alt="" />
                  {busy ? 'Conectando…' : 'Continuar con Google'}
                  <ArrowRight size={18} />
                </button>
                <p className="landing-flow-footnote">
                  Al continuar, aceptas la <a href="/privacidad">política de privacidad</a>.
                </p>
              </>
            )}

            {step === 'role' && (
              <>
                <div className="landing-flow-icon">
                  <Bike size={25} />
                </div>
                <p className="landing-flow-progress">TU CUENTA · 02 / 02</p>
                <h1>
                  ¿Cómo usarás
                  <br />
                  <em>LlamaGO?</em>
                </h1>
                <p className="landing-flow-copy">
                  Elige una opción para <strong>{user?.email}</strong>.
                </p>
                <div className="landing-role-list">
                  <button type="button" disabled={busy} onClick={() => register('PASSENGER')}>
                    <span>
                      <UserRound size={22} />
                    </span>
                    <div>
                      <strong>Soy pasajero</strong>
                      <small>Quiero pedir viajes, delivery o mandados.</small>
                    </div>
                    <ArrowRight size={20} />
                  </button>
                  <button type="button" disabled={busy} onClick={() => register('DRIVER')}>
                    <span>
                      <Bike size={22} />
                    </span>
                    <div>
                      <strong>Soy conductor</strong>
                      <small>Quiero recibir solicitudes y generar ingresos.</small>
                    </div>
                    <ArrowRight size={20} />
                  </button>
                </div>
                <p className="landing-flow-footnote">
                  Al elegir, se abrirá nuestro WhatsApp oficial (+591 73996252) con tu correo listo
                  para habilitar tu acceso en Google Play.
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    await signOut(auth);
                    setUser(null);
                    setStep('google');
                  }}
                  className="landing-other-account"
                >
                  Usar otra cuenta
                </button>
              </>
            )}

            {step === 'ready' && (
              <>
                <div className="landing-flow-icon">
                  <Check size={27} />
                </div>
                <p className="landing-flow-progress">SOLICITUD LISTA</p>
                <h1>
                  Un paso
                  <br />
                  <em>más.</em>
                </h1>
                <p className="landing-flow-copy">
                  Envía el mensaje por WhatsApp al <strong>+591 73996252</strong> con tu correo{' '}
                  <strong>{user?.email}</strong> para habilitarte el acceso en Google Play.
                </p>
                <div className="landing-flow-notice">
                  <ShieldCheck size={22} />
                  <div>
                    <strong>Acceso anticipado</strong>
                    <p>
                      Apenas aprobemos tu correo en Google Play Console te avisamos por WhatsApp
                      para que entres con el botón de abajo y descargues la app.
                    </p>
                  </div>
                </div>
                <a
                  href={buildWhatsAppUrl(selectedRole, user?.email)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="landing-primary landing-flow-primary"
                >
                  <span>Enviar solicitud por WhatsApp</span>
                  <span className="landing-button-arrow">
                    <MessageCircle size={20} />
                  </span>
                </a>
                <button type="button" onClick={openPlay} className="landing-google-button">
                  <span>Ya me aprobaron · Ir a Google Play</span>
                  <ArrowRight size={18} />
                </button>
              </>
            )}

            {error && (
              <p role="alert" className="landing-error">
                {error}
              </p>
            )}
          </div>

          <div className="landing-flow-aside" aria-hidden="true">
            <span>LLAMAGO · NAVIDAD</span>
            <strong>
              Nos vemos
              <br />
              <em>en el camino.</em>
            </strong>
            <div className="landing-aside-line" />
            <p>Tu ciudad se mueve contigo en toda Bolivia.</p>
          </div>
        </section>
      )}

      {/* Footer */}
      <footer className="landing-footer landing-wrap">
        <span className="landing-footer-brand">
          <img src="/logo-wide-dark-navidad.png" alt="LlamaGO" />
        </span>
        <span>Hecho en Riberalta para toda Bolivia.</span>
        <div className="landing-footer-links">
          <a href={SUPPORT_WA_URL} target="_blank" rel="noopener noreferrer">
            Soporte (+591 73996252) <ArrowUpRight size={14} />
          </a>
          <a href="/privacidad">
            Privacidad <ArrowUpRight size={14} />
          </a>
          <span>© LlamaGO</span>
        </div>
      </footer>
    </main>
  );
}
